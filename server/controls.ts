import type { RequestHandler, Request, Response, Router } from 'express';
import { badRequest, HttpError } from './errors.js';
import { Repo, isUuid } from './repo.js';
import { resolve, type Anchor } from '../src/evidence.js';
import type { DocumentItem, DocumentPage } from '../src/types.js';

export function dateOnly(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw badRequest('Choose a valid date');
  return value;
}
const id = (x: unknown) => {
  if (!isUuid(x)) throw badRequest('Invalid identifier');
  return x;
};
const denied = () => new HttpError(403, 'Permission denied or source no longer available');
async function check(repo: Repo, w: string, roles = ['admin', 'reviewer', 'requester']) {
  const { data, error } = await repo.db.rpc('desk_role', { w: id(w) });
  if (error) throw new HttpError(503, 'Workspace controls unavailable. Check database migrations.');
  if (!roles.includes(data)) throw denied();
  return data as string;
}
export async function admin(repo: Repo, w: string) {
  await check(repo, w, ['admin']);
}
function result<T>({ data, error }: { data: T; error: any }) {
  if (error) throw new HttpError(400, 'Operation failed. Check membership, versions and current access.');
  return data;
}
export function passages(doc: DocumentItem, pages: DocumentPage[], phrase: string): Anchor[] {
  const hits: Anchor[] = [];
  for (const page of pages) {
    if (page.document_id !== doc.id) continue;
    for (const match of page.content.matchAll(/[^\r\n]+?(?:[.!?](?=\s|$)|(?=\r|\n|$))/gu)) {
      const quote = match[0].trim();
      if (!quote || !quote.toLowerCase().includes(phrase.toLowerCase())) continue;
      const start = match.index! + match[0].indexOf(quote);
      hits.push({ version: doc.id, page: page.page_number, start, end: start + quote.length, quote });
      if (hits.length === 20) return hits;
    }
  }
  return hits;
}
export function compareVersions(docs: DocumentItem[], asOf: string, anchors: Anchor[]) {
  const active = docs.filter((d) => d.effective_on! <= asOf && (!d.ends_on || asOf < d.ends_on));
  const selected = anchors.filter((a) => a.version === active[0]?.id);
  return {
    status:
      active.length > 1
        ? 'Conflict'
        : !active.length || !selected.length
          ? 'Unsupported'
          : selected.length > 1
            ? 'Needs review'
            : 'Exact match',
    answer:
      active.length > 1
        ? 'Overlapping effective periods. Resolve the conflict before relying on either version.'
        : !active.length
          ? 'No version applies on this date.'
          : !selected.length
            ? 'No matching passage in the applicable version.'
            : selected.length > 1
              ? 'Several passages match. Review them together.'
              : selected[0].quote,
  };
}
export function rateTrace(anchors: Anchor[], quantity: unknown, unit: unknown) {
  if (!Number.isSafeInteger(quantity) || Number(quantity) <= 0 || typeof unit !== 'string' || !unit.trim())
    throw badRequest('Enter a positive whole quantity and matching unit.');
  const matches = anchors.flatMap((anchor) =>
    Array.from(
      anchor.quote.matchAll(/\b(USD|INR|EUR)\s+(\d+)(?:\.(\d{1,2}))?\s+per\s+([a-z]+)\b/gi),
      (m) => ({ anchor, m }),
    ),
  );
  if (matches.length !== 1 || matches[0].m[4].toLowerCase() !== unit.toLowerCase())
    throw badRequest('A single matching unit rate is required. Check units and date.');
  const { anchor, m } = matches[0],
    cents = Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0'));
  const total = Number(quantity) * cents;
  if (!Number.isSafeInteger(total)) throw badRequest('Result outside supported range');
  return {
    operand: anchor,
    quantity,
    unit,
    userSupplied: true,
    totalMinorUnits: total,
    currency: m[1].toUpperCase(),
    expression:
      m[0] +
      ' × ' +
      quantity +
      ' ' +
      unit +
      ' (user input) = ' +
      m[1].toUpperCase() +
      ' ' +
      (total / 100).toFixed(2),
  };
}
function describe(d: DocumentItem) {
  return {
    id: d.id,
    name: d.name,
    revision: d.revision,
    record_id: d.record_id,
    effective_on: d.effective_on,
    ends_on: d.ends_on,
    content_sha256: d.content_sha256,
    parser_version: d.parser_version,
  };
}
async function reopen(repo: Repo, runId: string) {
  const query = () =>
    repo.db.from('evidence_runs').select('*,review_events(*)').eq('id', id(runId)).maybeSingle();
  const run = result(await query());
  if (!run) throw denied();
  const snap = run.snapshot;
  const docs = (await Promise.all(
    run.document_ids.map((v: string) => repo.requireDocument(id(v))),
  )) as DocumentItem[];
  if (!Array.isArray(snap?.sources) || !Array.isArray(snap.anchors) || snap.sources.length !== docs.length)
    throw denied();
  const allDocs = await repo.listDocuments(run.workspace_id, 501);
  const current = allDocs.filter((d) => d.processing_status === 'ready');
  if (allDocs.length > 500) throw new HttpError(409, 'Review needs a narrower workspace scope.');
  let stale = false;
  for (const d of docs) {
    const source = snap.sources.find((s) => s.id === d.id);
    if (
      !d.content_sha256 ||
      source?.name !== d.name ||
      source.revision !== d.revision ||
      source.record_id !== d.record_id ||
      source.effective_on !== d.effective_on ||
      source.parser_version !== d.parser_version ||
      source.content_sha256 !== d.content_sha256 ||
      d.workspace_id !== run.workspace_id ||
      d.processing_status !== 'ready'
    )
      throw denied();
    if (
      source.ends_on !== d.ends_on ||
      current.some(
        (other) =>
          other.record_id === d.record_id &&
          !run.document_ids.includes(other.id) &&
          (snap.method !== 'strict-extract-v1' || other.revision! > d.revision!),
      )
    )
      stale = true;
  }
  const pages = (await Promise.all(docs.map((d) => repo.getPages(d.id))))
    .flat()
    .map((p) => ({ version: p.document_id, page: p.page_number, text: p.content }));
  if (!snap.anchors.every((a) => typeof a?.quote === 'string' && resolve(pages, a))) throw denied();
  // RLS authorizes access. Independently check submitted data before presenting it as evidence.
  if (snap.method === 'strict-extract-v1') {
    if (
      !snap.anchors.length ||
      snap.status !== 'Needs review' ||
      snap.answer !== snap.anchors.map((a, i) => a.quote + ' [S' + (i + 1) + ']').join('\n\n') ||
      snap.calculation
    )
      throw denied();
  } else if (snap.method === 'literal-sentence-v1') {
    if (
      typeof snap.phrase !== 'string' ||
      !snap.phrase.trim() ||
      docs.some((d) => d.record_id !== docs[0].record_id)
    )
      throw denied();
    const frozen = docs.map((d) => ({ ...d, ends_on: snap.sources.find((s) => s.id === d.id).ends_on }));
    const expected = frozen.flatMap((d) =>
      passages(
        d,
        pages
          .filter((p) => p.version === d.id)
          .map((p) => ({ id: '', document_id: d.id, content: p.text, page_number: p.page })),
        snap.phrase,
      ),
    );
    const answer = compareVersions(frozen, dateOnly(snap.asOf), expected);
    if (
      answer.status !== snap.status ||
      answer.answer !== snap.answer ||
      expected.some(
        (a) =>
          !snap.anchors.some(
            (b) => a.start === b.start && a.page === b.page && a.version === b.version && a.quote === b.quote,
          ),
      )
    )
      throw denied();
    if (snap.calculation) {
      const active = frozen.filter(
        (d) => d.effective_on! <= snap.asOf && (!d.ends_on || snap.asOf < d.ends_on),
      );
      const calculated = rateTrace(
        expected.filter((a) => active.length === 1 && a.version === active[0].id),
        snap.calculation.quantity,
        snap.calculation.unit,
      );
      if (
        calculated.expression !== snap.calculation.expression ||
        calculated.totalMinorUnits !== snap.calculation.totalMinorUnits ||
        calculated.currency !== snap.calculation.currency ||
        !snap.calculation.userSupplied
      )
        throw denied();
    }
  } else throw denied();
  const fresh = result(await query());
  if (!fresh) throw denied();
  fresh.review_events.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { ...fresh, stale };
}
type Secure = (fn: (req: Request, res: Response, repo: Repo) => Promise<unknown>) => RequestHandler;
export function controls(api: Router, secured: Secure) {
  api.get(
    '/controls/:workspace/evaluate',
    secured(async (req, res, repo) => {
      await admin(repo, id(req.params.workspace));
      const { evaluate } = await import('./evaluation.js');
      res.json(evaluate());
    }),
  );
  api.get(
    '/controls/:workspace',
    secured(async (req, res, repo) => {
      const w = id(req.params.workspace),
        role = await check(repo, w);
      // Authorize first, then fetch the two independent lists together.
      const [membership, history] = await Promise.all([
        role === 'admin'
          ? repo.db.from('workspace_members').select('*').eq('workspace_id', w)
          : null,
        repo.db.from('evidence_runs')
          .select('id,created_at,document_ids,review_events(verdict,created_at),status:snapshot->>status')
          .eq('workspace_id', w)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);
      const members = membership ? result(membership) : [];
      const runs = result(history);
      res.json({ role, members, runs });
    }),
  );
  api.post(
    '/controls/:workspace/members',
    secured(async (req, res, repo) => {
      const w = id(req.params.workspace);
      await admin(repo, w);
      const member_id = id(req.body?.memberId),
        role = req.body?.role;
      if (member_id === repo.userId) throw badRequest('Owner role is fixed');
      const q = repo.db.from('workspace_members');
      if (role === 'remove') result(await q.delete().eq('workspace_id', w).eq('member_id', member_id));
      else if (['requester', 'reviewer'].includes(role))
        result(await q.upsert({ workspace_id: w, member_id, role }));
      else throw badRequest('Unknown role');
      res.json({ success: true });
    }),
  );
  api.post(
    '/documents/:id/lifecycle',
    secured(async (req, res, repo) => {
      const d = await repo.requireDocument(id(req.params.id));
      await admin(repo, d.workspace_id);
      if (req.body?.action === 'revoke') result(await repo.db.rpc('revoke_version', { v: d.id }));
      else if (req.body?.action === 'supersede') {
        const ends_on = dateOnly(req.body?.endsOn);
        if (ends_on <= d.effective_on! || d.ends_on) throw badRequest('Invalid end of validity');
        result(await repo.db.from('documents').update({ ends_on }).eq('id', d.id).select('id').single());
      } else if (req.body?.action === 'reindex') {
        if (!d.content_sha256)
          throw badRequest('Upload this legacy source again to establish its fingerprint.');
        result(
          await repo.db
            .from('documents')
            .update({ processing_status: 'extracting', chunks_total: 0, chunks_embedded: 0 })
            .eq('id', d.id)
            .select('id')
            .single(),
        );
      } else throw badRequest('Unknown lifecycle action');
      res.json({ success: true });
    }),
  );
  api.post(
    '/controls/:workspace/runs',
    secured(async (req, res, repo) => {
      const w = id(req.params.workspace);
      await check(repo, w);
      const record = id(req.body?.recordId),
        asOf = dateOnly(req.body?.asOf);
      const phrase = typeof req.body?.phrase === 'string' ? req.body.phrase.trim() : '';
      if (!phrase || phrase.length > 150) throw badRequest('Enter a phrase up to 150 characters');
      const rows = result(
        await repo.db
          .from('documents')
          .select('id')
          .eq('workspace_id', w)
          .eq('record_id', record)
          .eq('processing_status', 'ready')
          .limit(21),
      )!;
      if (!rows.length || rows.length > 20) throw badRequest('Select a record with 1–20 ready versions');
      const docs = (await Promise.all(rows.map((d) => repo.requireDocument(d.id)))).sort(
        (a, b) => a.revision! - b.revision!,
      );
      if (docs.some((d) => !d.content_sha256)) throw badRequest('Re-upload legacy versions before review.');
      const rowsByDoc = await Promise.all(docs.map(async (d) => ({ d, pages: await repo.getPages(d.id) })));
      const anchors = rowsByDoc.flatMap(({ d, pages }) => passages(d, pages, phrase));
      const dates = rowsByDoc.flatMap(({ d, pages }) => passages(d, pages, d.effective_on!).slice(0, 1));
      const outcome = compareVersions(docs, asOf, anchors);
      const active = docs.filter((d) => d.effective_on! <= asOf && (!d.ends_on || asOf < d.ends_on));
      const calculation =
        req.body.quantity != null
          ? rateTrace(
              anchors.filter((a) => active.length === 1 && a.version === active[0].id),
              req.body.quantity,
              req.body.unit,
            )
          : undefined;
      const snapshot = {
        ...outcome,
        calculation,
        sources: docs.map(describe),
        anchors: [
          ...anchors,
          ...dates.filter(
            (date) =>
              !anchors.some(
                (a) => a.version === date.version && a.page === date.page && a.start === date.start,
              ),
          ),
        ],
        asOf,
        phrase,
        method: 'literal-sentence-v1',
        limitPerVersion: 20,
      };
      const run = result(
        await repo.db
          .from('evidence_runs')
          .insert({ workspace_id: w, document_ids: docs.map((d) => d.id), snapshot })
          .select('id')
          .single(),
      );
      res.json(await reopen(repo, run!.id));
    }),
  );
  api.post(
    '/messages/:id/submit',
    secured(async (req, res, repo) => {
      const m = result(
        await repo.db
          .from('messages')
          .select('*')
          .eq('id', id(req.params.id))
          .eq('role', 'assistant')
          .maybeSingle(),
      );
      if (!m?.metadata?.selectionModel || !m.metadata.citations?.length)
        throw badRequest('Submit a verified strict-mode answer.');
      const thread = await repo.requireConversation(m.conversation_id);
      const anchors: Anchor[] = m.metadata.citations.map((c) => c.anchor);
      const docs = await Promise.all(
        [...new Set(anchors.map((a) => id(a.version)))].map((v) => repo.requireDocument(v)),
      );
      if (docs.some((d) => !d.content_sha256 || d.workspace_id !== thread.workspace_id)) throw denied();
      const pages = (await Promise.all(docs.map((d) => repo.getPages(d.id))))
        .flat()
        .map((p) => ({ version: p.document_id, page: p.page_number, text: p.content }));
      if (!anchors.every((a) => resolve(pages, a))) throw denied();
      const snapshot = {
        sources: docs.map(describe),
        anchors,
        method: 'strict-extract-v1',
        model: m.metadata.selectionModel,
        temperature: 0,
        phrase: m.metadata.query,
        verification: m.metadata.verification,
        answer: anchors.map((a, i) => a.quote + ' [S' + (i + 1) + ']').join('\n\n'),
        status: 'Needs review',
        asOf: m.created_at.slice(0, 10),
      };
      const run = result(
        await repo.db
          .from('evidence_runs')
          .insert({ workspace_id: thread.workspace_id, document_ids: docs.map((d) => d.id), snapshot })
          .select('id')
          .single(),
      );
      res.json({ id: run!.id });
    }),
  );
  api.get(
    '/runs/:id',
    secured(async (req, res, repo) => res.json(await reopen(repo, req.params.id))),
  );
  api.post(
    '/runs/:id/reviews',
    secured(async (req, res, repo) => {
      const run = await reopen(repo, req.params.id);
      await check(repo, run.workspace_id, ['admin', 'reviewer']);
      const { verdict, rationale } = req.body ?? {};
      if (
        !['Approve', 'Reject', 'Needs review'].includes(verdict) ||
        typeof rationale !== 'string' ||
        !rationale.trim() ||
        rationale.length > 2000
      )
        throw badRequest('Choose a verdict and give a rationale.');
      if (verdict === 'Approve' && (run.stale || ['Unsupported', 'Conflict'].includes(run.snapshot.status)))
        throw badRequest('Resolve conflicts or rerun stale evidence first.');
      result(
        await repo.db.from('review_events').insert({ run_id: run.id, verdict, rationale: rationale.trim() }),
      );
      res.json(await reopen(repo, run.id));
    }),
  );
  api.get(
    '/runs/:id/export',
    secured(async (req, res, repo) => {
      const run = await reopen(repo, req.params.id);
      if (
        run.stale ||
        run.review_events[0]?.verdict !== 'Approve' ||
        ['Unsupported', 'Conflict'].includes(run.snapshot.status)
      )
        throw new HttpError(409, 'Export requires current evidence and approval.');
      res.json({ exportedAt: new Date().toISOString(), run });
    }),
  );
}
