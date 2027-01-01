import fs from 'node:fs';
import { describe, it, vi, expect } from 'vitest';
import { chromium } from 'playwright';
import express from 'express';
import { database } from './database';
import { createApp } from '../server/app';
import type { AddressInfo } from 'node:net';

// Only this test process supplies synthetic identities, binary transfers and vectors.
const uid = '11111111-1111-4111-8111-111111111111';
const reviewer = '22222222-2222-4222-8222-222222222222';
let db: Awaited<ReturnType<typeof database>>;
const files = new Map<string, Buffer>();
vi.mock('../server/gemini', () => ({
  GEMINI_MODELS: { TEXT_GENERATION: 'fixture' },
  generateContentSafe: async ({ contents }) => {
    if (contents.startsWith('DOCUMENT'))
      return {
        text: JSON.stringify({
          executiveSummary: 'Review deadline',
          keyTakeaways: ['Review'],
          keyTopics: ['SOP'],
          structure:[{heading:'Review',summary:'Deadline',sourceKey:'P1'}],
          majorFindings:[{finding:'Review deadline',sourceKey:'P1'}],
          entities: [],
          questions: [{question:'How many days?',options: ['5', '10','15','20'], explanation:'Five days.',sourceKey:'P1', correctAnswerIndex: 0 }],
          similarities: ['deadline'],
          differences: ['days'],
          synthesis: 'Changed deadline',
        }),
      };
    const { passages } = JSON.parse(contents);
    return {
      text: JSON.stringify([{text: 'You have 5 business days to respond.', keys: passages.filter((p) => p.text.includes('5 business days')).map((p) => p.key)}]),
    };
  },
}));
vi.mock('../server/embeddings', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  embedQuery: async () => Array(768).fill(0.01),
  embedDocuments: async (texts: string[]) => texts.map(() => Array(768).fill(0.01)),
}));
vi.mock('../server/supabase', () => ({
  authenticate: async (req) => {
    const user = req.headers.authorization?.slice(7);
    if (![uid, reviewer].includes(user)) throw Error('Missing test identity');
    return { user: { id: user }, db: adapter(user) };
  },
}));

// Minimal PostgREST transport for exercising production Repo against actual RLS.
function adapter(user: string) {
  const query = async (sql: string, args: any[] = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated;select set_config('request.jwt.claim.sub','${user}',true)`);
      const rows = (await tx.query(sql, args)).rows;
      return JSON.parse(JSON.stringify(rows), (k, v) =>
        ['effective_on', 'ends_on'].includes(k) && v ? v.slice(0, 10) : v,
      );
    });
  return {
    storage: {
      from: () => ({
        createSignedUploadUrl: async (path) => ({ data: { path, token: 'test' } }),
        download: async (path) => ({
          data: files.get(path) ? new Blob([new Uint8Array(files.get(path)!)]) : null,
        }),
        createSignedUrl: async (path) => ({ data: { signedUrl: 'data:application/pdf;base64,' + files.get(path)!.toString('base64') } }),
      }),
    },
    rpc: async (name, args) =>
      name === 'match_document_chunks'
        ? {
            data: await query(
              'select * from match_document_chunks($1::vector,$2,$3,$4,$5)',
              Object.values(args),
            ),
          }
        : { data: (await query('select ' + name + '($1) as result', Object.values(args)))[0].result },
    from: (table: string) => {
      let op = 'select',
        body: any,
        one = false,
        order = '',
        limit = '',
        fields = '';
      const where: string[] = [],
        args: any[] = [];
      const param = (v) => {
        args.push(v);
        return '$' + args.length;
      };
      const col = (s: string) => {
        if (!/^[a-z_0-9]+$/.test(s)) throw Error('column');
        return s;
      };
      const q = {
        select(f = '*') {
          fields = f;
          return q;
        },
        insert(b) {
          op = 'insert';
          body = b;
          return q;
        },
        upsert(b) {
          op = 'upsert';
          body = b;
          return q;
        },
        update(b) {
          op = 'update';
          body = b;
          return q;
        },
        delete() {
          op = 'delete';
          return q;
        },
        single() {
          one = true;
          return q;
        },
        maybeSingle() {
          one = true;
          return q;
        },
        eq(k, v) {
          where.push(col(k) + '=' + param(v));
          return q;
        },
        contains(k, v) {
          where.push(col(k) + ' @> ' + param(v) + '::uuid[]');
          return q;
        },
        gte(k, v) {
          where.push(col(k) + '>=' + param(v));
          return q;
        },
        is(k) {
          where.push(col(k) + ' is null');
          return q;
        },
        not(k, what) {
          where.push(col(k) + (what === 'in' ? " not in ('ready','failed')" : ' is not null'));
          return q;
        },
        or() {
          where.push('(lock_until is null or lock_until<now())');
          return q;
        },
        limit(n) {
          limit = ' limit ' + Number(n);
          return q;
        },
        order(k, opt) {
          order = ' order by ' + col(k) + (opt.ascending ? ' asc' : ' desc');
          return q;
        },
        async then(ok, fail) {
          try {
            const filter = where.length ? ' where ' + where.join(' and ') : '';
            let sql = 'select * from ' + col(table) + filter + order + limit;
            if (op === 'insert' || op === 'upsert') {
              const rows = Array.isArray(body) ? body : [body],
                keys = Object.keys(rows[0]).map(col);
              sql =
                'insert into ' +
                table +
                ' (' +
                keys +
                ') values ' +
                rows.map((row) => '(' + keys.map((k) => param(row[k])) + ')').join(',') +
                (op === 'upsert'
                  ? ' on conflict (workspace_id,member_id) do update set role=excluded.role'
                  : '') +
                ' returning *';
            }
            if (op === 'update')
              sql =
                'update ' +
                table +
                ' set ' +
                Object.keys(body)
                  .map((k) => col(k) + '=' + param(body[k]))
                  .join(',') +
                filter +
                ' returning *';
            if (op === 'delete') sql = 'delete from ' + table + filter + ' returning *';
            const rows = await query(sql, args);
            if (fields.includes('review_events('))
              for (const row of rows) {
                row.review_events = await query('select * from review_events where run_id=$1', [row.id]);
                row.status = row.snapshot.status;
              }
            ok({ data: one ? (rows[0] ?? null) : rows, count: rows.length });
          } catch (e) {
            console.error(table, op, (e as Error).message);
            fail(e);
          }
        },
      };
      return q;
    },
  };
}
describe.runIf(!!process.env.PRIVATE_E2E)('private browser workflow', () => {
  it('uploads TXT and PDF, compares, reviews, exports and revokes', async () => {
    db = await database();
    const dir = 'supabase/migrations/';
    for (const file of fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .sort())
      await db.exec(fs.readFileSync(dir + file, 'utf8'));
    await db.exec(`grant all on all tables in schema public to authenticated;
 insert into auth.users(id,email) values ('${uid}','owner@example.test'),('${reviewer}','reviewer@example.test')`);
    const app = createApp();
    app.use(express.static('.test-build'));
    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const browser = await chromium.launch({ executablePath: process.env.CHROME });
    const page = await browser.newPage({ viewport: { width: 1380, height: 900 } });
    page.setDefaultTimeout(6000);
    const generated = await browser.newPage();
    await generated.setContent(
      '<h1>Incident review</h1><p>Effective 2026-04-01</p><p>Respond within 5 business days of receipt.</p>',
    );
    const pdf = await generated.pdf();
    await generated.close();
    const fixture = 'https://fixture.invalid';
    await page.route(fixture + '/**', async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'PUT,POST,GET,OPTIONS',
      };
      if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 200 });
      const user = {
        id: uid,
        email: 'owner@example.test',
        user_metadata: {},
        app_metadata: {},
        aud: 'authenticated',
      };
      if (path.startsWith('/auth/'))
        return route.fulfill({
          headers,
          json: path.endsWith('user')
            ? user
            : { access_token: uid, refresh_token: 'fixture', expires_in: 3600, token_type: 'bearer', user },
        });
      if (path.startsWith('/files/'))
        return route.fulfill({ headers, body: files.get(path.slice(7)), contentType: 'application/pdf' });
      const payload = req.postDataBuffer()!;
      const form = await new Response(new Uint8Array(payload), {
        headers: { 'content-type': req.headers()['content-type'] },
      }).formData();
      const file = Array.from(form.values()).find((f) => typeof f !== 'string') as File;
      files.set(path.split('/documents/')[1], Buffer.from(await file.arrayBuffer()));
      await route.fulfill({ headers, json: { Key: path } });
    });
    const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
    const click = async (name: string) => button(name).click();
    const call = async (path: string, user = uid, body?: unknown) =>
      fetch(base + '/api' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
    page.on('pageerror', (e) => console.error(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url());
    });
    try {
      await page.goto(base + '/#signin');
      await page.locator('#email').fill('owner@example.test');
      await page.locator('#password').fill('only-a-fixture');
      await click('Sign in with email');
      await click('Evidence & review');
      await page.locator('.controls input[type=date]').fill('2025-01-01');
      await page
        .locator('input[name=file]')
        .setInputFiles({
          name: 'prior.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('Respond within 10 business days of receipt.'),
        });
      await click('Create record');
      await page.getByText(/Version indexed/).waitFor();
      await page.locator('.controls input[type=date]').fill('2026-04-01');
      await page
        .locator('input[name=file]')
        .setInputFiles({ name: 'revised.pdf', mimeType: 'application/pdf', buffer: pdf });
      await click('Add version');
      await page.getByText('revised.pdf · v2', { exact: true }).waitFor();
      await page.getByText(/Version indexed/).waitFor();
      await click('Documents');
      const library = page.locator('li').filter({ hasText: 'revised.pdf' });
      for (const tool of ['Summary', 'Quiz', 'Insights']) {
        await library.getByRole('button', { name: tool, exact: true }).first().click();
        if (tool === 'Quiz') await page.getByText('5', { exact: true }).click();
        await click('Open page 1');
        const source = page.getByRole('dialog', { name: 'Source page' });
        await source.getByText(/Matching PDF text blocks/).waitFor();
        expect(await source.locator('mark').textContent()).toContain('5 business days');
        await click('Back to analysis');
        await click('Close');
      }
      await click('Overview');
      await click('Evidence & review');
      page.on('dialog', (d) => d.accept());
      const ws = (await db.query<any>('select id from workspaces')).rows[0].id;
      const record = (await db.query<any>('select record_id from documents limit 1')).rows[0].record_id;
      const overlap = await (
        await call('/controls/' + ws + '/runs', uid, {
          recordId: record,
          asOf: '2026-05-12',
          phrase: 'business days',
        })
      ).json();
      expect(overlap.snapshot.status).toBe('Conflict');
      expect(
        (await call('/runs/' + overlap.id + '/reviews', uid, { verdict: 'Approve', rationale: 'ambiguous' }))
          .status,
      ).toBe(400);
      await page.locator('.controls article').filter({ hasText: 'prior.txt' }).getByText('Supersede').click();
      await click('Confirm supersede');
      await page.getByText('Version updated.').waitFor();
      await click('Compare');
      await click('Compare and save');
      await page.getByRole('button', { name: /p. 1 .*5 business days/ }).click();
      await page.getByText(/Matching PDF text blocks/).waitFor();
      expect(await page.locator('mark').innerText()).toContain('5 business days');
      await page.screenshot({ path: 'docs/private-source.png' });
      await click('Close source');
      expect((await (await call('/runs/' + overlap.id)).json()).stale).toBe(true);
      const {
        rows: [run],
      } = await db.query<any>('select * from evidence_runs order by created_at desc');
      expect(run.snapshot.anchors.some((a) => a.quote.includes('2026-04-01'))).toBe(true);
      expect((await call('/runs/' + run.id + '/export')).status).toBe(409);
      const version = run.document_ids[1];
      for (const path of ['summarize', 'extract', 'quiz', 'insights', 'compare']) {
        const response = await call('/' + path, uid, {
          force: true,
          documentId: version,
          documentIdA: version,
          documentIdB: run.document_ids[0],
        });
        expect(response.status, path).toBe(200);
      }
      const search = '/search?workspaceId=' + run.workspace_id + '&q=receipt';
      expect((await (await call(search)).json()).hits.some((h) => h.document_id === version)).toBe(true);
      const chat = await (
        await call('/chat', uid, {
          query: 'How long from receipt?',
          workspaceId: run.workspace_id,
          documentIds: [version],
        })
      ).json();
      expect(chat.message?.content, JSON.stringify(chat)).toContain('5 business days');
      const submitted = await (await call('/messages/' + chat.message.id + '/submit', uid, {})).json();
      expect(submitted.id).toBeTruthy();
      const review = '/runs/' + run.id + '/reviews';
      const change = (role: string) =>
        call('/controls/' + run.workspace_id + '/members', uid, { role, memberId: reviewer });
      expect((await change('requester')).status).toBe(200);
      expect((await call(review, reviewer, { verdict: 'Approve', rationale: 'test' })).status).toBe(403);
      expect((await change('reviewer')).status).toBe(200);
      expect(
        (await call(review, reviewer, { verdict: 'Needs review', rationale: 'second check' })).status,
      ).toBe(200);
      await page.getByLabel('Verdict').selectOption('Approve');
      await page.getByLabel('Rationale').fill('Verified corrected review window.');
      await click('Record decision');
      await button('Export evidence').waitFor();
      await page.reload();
      await click('Evidence & review');
      await click('Reviews');
      await page.getByRole('button', { name: /Approve ·/ }).click();
      const download = page.waitForEvent('download');
      await click('Export evidence');
      const bundle = JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
      expect(bundle.run.review_events).toHaveLength(2);
      await page.screenshot({ path: 'docs/private-review.png' });
      await click('Evaluation');
      await click('Run evaluation');
      await page.getByText(/Category errors/).waitFor();
      await click('Reviews');
      await page.getByLabel('Appearance').selectOption('Dark');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => document.documentElement.dataset.mode === 'Dark');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: 'docs/private-mobile.png' });
      await click('Versions');
      await page.locator('.controls article').filter({ hasText: 'revised.pdf' }).getByText('Revoke').click();
      await click('Confirm revoke');
      await page.getByText('Version updated.').waitFor();
      expect((await (await call(search)).json()).hits.some((h) => h.document_id === version)).toBe(false);
      expect((await (adapter(uid) as any).from('analysis_runs').select('*')).data).toHaveLength(0);
      expect((await call('/conversations/' + chat.message.conversation_id + '/messages')).status).toBe(404);
      for (const actor of [uid, reviewer])
        for (const path of [
          '/runs/' + submitted.id,
          '/runs/' + run.id,
          '/runs/' + run.id + '/export',
          '/documents/' + version,
          '/documents/' + version + '/download-url',
        ]) {
          expect([403, 404], path).toContain((await call(path, actor)).status);
        }

      // The modal must resume the stored document, even with an old, truncated provider error.
      await page.setViewportSize({width:1380,height:900});
      let uploads = 0;
      const processed: string[] = [];
      page.on('request', req => {
        if (req.url().endsWith('/documents/upload-url')) uploads++;
      });
      await page.route('**/api/documents/*/process', async route => {
        const url = route.request().url();
        processed.push(url);
        const document = {id:url.split('/').at(-2), workspace_id:ws, name:'quota.txt',
          processing_status:'failed', processing_error:'{"error":{"code":429,"message":"You exceeded your current quota'};
        if (processed.length === 1) return route.fulfill({json:{document,more:false}});
        if (processed.length === 2) return route.fulfill({json:{
          document:{...document,processing_status:'embedding',processing_error:null,chunks_total:20,chunks_embedded:16,retry_at:new Date(Date.now()+1200).toISOString()},
          more:true,retryAfterMs:1200
        }});
        await route.continue();
      });
      await click('Upload files');
      const modal = page.getByRole('dialog',{name:'Upload documents'});
      await modal.locator('input[type=file]').setInputFiles({name:'quota.txt', mimeType:'text/plain',buffer:Buffer.from('This test document should be uploaded only once.')});
      await modal.getByText(/Gemini reached its indexing limit/).waitFor();
      await modal.getByRole('button',{name:'Retry'}).click();
      await modal.getByText(/16 of 20 passages indexed/).waitFor();
      await modal.getByText('Ready',{exact:true}).waitFor();
      expect(uploads).toBe(1);
      expect(processed).toHaveLength(3);
      expect(new Set(processed).size).toBe(1);
    } catch (e) {
      console.log((await page.locator('body').innerText()).slice(-750));
      throw e;
    } finally {
      await browser.close();
      server.close();
      await db.close();
    }
  }, 60000);
});
