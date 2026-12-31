/**
 * Runs the real migrations against an in-process PostgreSQL (PGlite + pgvector) with minimal
 * stand-ins for Supabase's `auth` and `storage` schemas, then proves the security claims:
 * tenant isolation via RLS, write-checks, hybrid search, and idempotent re-runs.
 */
import fs from 'fs';
import path from 'path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const read = (f: string) => fs.readFileSync(path.join(__dirname, '../supabase/migrations', f), 'utf8');
const vec = (i: number) => '[' + Array.from({ length: 768 }, (_, k) => (k === i ? 1 : 0)).join(',') + ']';

let db: PGlite;
let wsA: string;
let wsB: string;
let docA: string;

async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false), set_config('request.jwt.claim.role','authenticated',false);`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { vector, pg_trgm } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
    grant usage on schema public, auth, storage to authenticated, anon;
  `);
  await db.exec(read('20260902_init_documind_schema.sql'));
  await db.exec(read('20261213_documind_v2_vercel.sql'));
  await db.exec(read('20261231_provenance.sql'));
  await db.exec(`grant all on all tables in schema public to authenticated; grant all on all tables in schema storage to authenticated; grant execute on all functions in schema public to authenticated;`);
  await db.exec(`insert into auth.users(id,email) values ('${A}','a@x.com'),('${B}','b@x.com')`);

  await as(A, async () => {
    wsA = (await db.query<any>(`insert into workspaces(user_id,name) values ('${A}','A ws') returning id`)).rows[0].id;
    docA = (await db.query<any>(`insert into documents(workspace_id,user_id,name,file_type,processing_status) values ('${wsA}','${A}','a.pdf','pdf','ready') returning id`)).rows[0].id;
    await db.query(
      `insert into document_chunks(document_id,page_number,chunk_index,content,embedding,metadata) values
        ('${docA}',1,0,'Container compute costs 14500 dollars and storage costs 6200',$1,'{"document_name":"a.pdf"}'),
        ('${docA}',2,1,'General availability is planned for January 2027',$2,'{"document_name":"a.pdf"}'),
        ('${docA}',3,2,'pending chunk with no embedding yet about budgets',NULL,'{"document_name":"a.pdf"}')`,
      [vec(0), vec(1)]
    );
  });
  await as(B, async () => {
    wsB = (await db.query<any>(`insert into workspaces(user_id,name) values ('${B}','B ws') returning id`)).rows[0].id;
  });
}, 60_000);

describe('migrations', () => {
  it('are idempotent (v2 can be re-run)', async () => {
    await expect(db.exec(read('20261213_documind_v2_vercel.sql'))).resolves.toBeDefined();
  });

  it('create a profile automatically on sign-up', async () => {
    const r = await db.query<any>('select count(*)::int n from public.profiles');
    expect(r.rows[0].n).toBe(2);
  });
});

describe('row level security', () => {
  it("hides another user's documents and chunks", async () => {
    await as(B, async () => {
      expect((await db.query<any>('select count(*)::int n from documents')).rows[0].n).toBe(0);
      expect((await db.query<any>('select count(*)::int n from document_chunks')).rows[0].n).toBe(0);
    });
  });

  it("blocks inserting a document into someone else's workspace", async () => {
    await as(B, async () => {
      await expect(db.query(`insert into documents(workspace_id,user_id,name,file_type) values ('${wsA}','${B}','evil.pdf','pdf')`)).rejects.toThrow(/row-level security/);
    });
  });

  it('blocks spoofing user_id', async () => {
    await as(B, async () => {
      await expect(db.query(`insert into workspaces(user_id,name) values ('${A}','spoof')`)).rejects.toThrow(/row-level security/);
    });
  });

  it('blocks analysis rows pointing at a foreign workspace', async () => {
    await as(A, async () => {
      await db.query(`insert into analysis_runs(user_id,workspace_id,document_ids,kind,result) values ('${A}','${wsA}',ARRAY['${docA}']::uuid[],'summary','{"x":1}')`);
      await expect(db.query(`insert into analysis_runs(user_id,workspace_id,document_ids,kind,result) values ('${A}','${wsB}',ARRAY[]::uuid[],'summary','{}')`)).rejects.toThrow(/row-level security/);
    });
  });

  it('isolates storage objects by <user_id>/ folder', async () => {
    await as(A, async () => {
      await db.query(`insert into storage.objects(bucket_id,name,owner) values ('documents','${A}/d1/a.pdf','${A}')`);
      await expect(db.query(`insert into storage.objects(bucket_id,name,owner) values ('documents','${B}/d1/evil.pdf','${A}')`)).rejects.toThrow(/row-level security/);
    });
    await as(B, async () => {
      expect((await db.query<any>('select count(*)::int n from storage.objects')).rows[0].n).toBe(0);
    });
  });
});

describe('match_document_chunks (hybrid search)', () => {
  it("returns nothing for another user's workspace", async () => {
    await as(B, async () => {
      const r = await db.query<any>(`select * from match_document_chunks($1::vector,'budget','${wsA}'::uuid,null,5)`, [vec(0)]);
      expect(r.rows).toHaveLength(0);
    });
  });

  it('fuses vector similarity and keyword rank, best match first', async () => {
    await as(A, async () => {
      const r = await db.query<any>(`select page_number, similarity, keyword_score from match_document_chunks($1::vector,'compute costs','${wsA}'::uuid,null,5)`, [vec(0)]);
      expect(r.rows[0].page_number).toBe(1);
      expect(r.rows[0].similarity).toBeCloseTo(1);
      expect(r.rows[0].keyword_score).toBeGreaterThan(0);
    });
  });

  it('falls back to keyword-only when the query embedding is NULL', async () => {
    await as(A, async () => {
      const r = await db.query<any>(`select page_number from match_document_chunks(NULL,'general availability','${wsA}'::uuid,null,5)`);
      expect(r.rows.map((x: any) => x.page_number)).toEqual([2]);
    });
  });

  it('honours the document filter and ignores chunks without embeddings in the vector branch', async () => {
    await as(A, async () => {
      const r = await db.query<any>(`select page_number from match_document_chunks($1::vector,'zzz','${wsA}'::uuid,ARRAY['${docA}']::uuid[],5)`, [vec(1)]);
      expect(r.rows[0].page_number).toBe(2);
      expect(r.rows.some((x: any) => x.page_number === 3)).toBe(false);
    });
  });

  it('excludes documents that are not ready', async () => {
    await as(A, async () => {
      await db.query(`update documents set processing_status='embedding' where id='${docA}'`);
      const r = await db.query<any>(`select * from match_document_chunks($1::vector,'compute','${wsA}'::uuid,null,5)`, [vec(0)]);
      expect(r.rows).toHaveLength(0);
      await db.query(`update documents set processing_status='ready' where id='${docA}'`);
    });
  });
});

it('locks source identity and rejects duplicates in a workspace',async()=>{
 await db.exec(read('20261231_provenance.sql'))
 await as(A,async()=>{
 await db.exec(`update documents set content_sha256=repeat('a',64) where id='${docA}'`)
 await expect(db.exec(`update documents set content_sha256=null where id='${docA}'`)).rejects.toThrow(/immutable/)
 await expect(db.exec(`insert into documents(workspace_id,user_id,name,file_type,content_sha256) values ('${wsA}','${A}','copy.pdf','pdf',repeat('a',64))`)).rejects.toThrow(/unique/)
 })
})
