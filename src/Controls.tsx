import { indexingMessage } from './lib/indexing';
import { useState, useEffect, useRef } from 'react';
import { api, post, request } from './services/api';
import type { DocumentItem, Workspace, Citation } from './types';
import type { Anchor } from './evidence';
import { DocumentReader } from './components/workspace/DocumentReader';
import './controls.css';

type Event = { verdict: string; rationale: string; created_at: string; reviewer: string };
type Summary = {
  id: string;
  status: string;
  created_at: string;
  document_ids: string[];
  review_events: Event[];
};
type Index = { role: NonNullable<Workspace['role']>; members: { member_id: string; role: string }[]; runs: Summary[] };
type Run = Summary & {
  stale: boolean;
  snapshot: {
    calculation?: { expression: string };
    sources: DocumentItem[];
    status: string;
    asOf: string;
    phrase: string;
    answer: string;
    anchors: Anchor[];
  };
};
const today = () => new Date().toISOString().slice(0, 10);
const latest = (r: Summary) =>
  [...r.review_events].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.verdict;
export function Controls({
  initialTab="Versions",
  workspace,
  userId,
  onRole,
  refresh,
}: {
  initialTab?:string;
  workspace: Workspace;
  userId: string;
  onRole: (role: Index['role']) => void;
  refresh: () => void;
}) {
  const base = '/controls/' + workspace.id;
  const [evaluation, report] = useState<{
    configuration: string;
    metrics: Record<string, string>;
    outcomes: { category: string; passed: boolean }[];
  }>();
  const [index, setIndex] = useState<Index>();
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [record, pick] = useState('');
  const [tab, view] = useState(initialTab);
  const [date, asOf] = useState(today);
  const [pasteText, setPasteText] = useState(false);
  const [filter, search] = useState('');
  const [run, setRun] = useState<Run>();
  const [busy, wait] = useState(false);
  const [notice, say] = useState('');
  const [queueFilter, filterQueue] = useState(initialTab==='Reviews'?'Pending':'All');
  const [source, show] = useState<{ doc: DocumentItem; citation?: Citation }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const admin = index?.role === 'admin';
  const records = Array.from(new Map(docs.map((d) => [d.record_id, d])).values());
  const selected = record || records[0]?.record_id;
  const reload = async () => {
    const [next, items] = await Promise.all([request<Index>(base), api.getDocuments(workspace.id)]);
    setIndex(next);
    onRole(next.role);
    setDocs(items);
  };
  async function perform(job: () => Promise<void>) {
    wait(true);
    say('');
    try {
      await job();
    } catch (e) {
      setRun(undefined);
      show(undefined);
      say(e instanceof Error ? e.message : 'Request failed');
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void perform(reload);
  }, [workspace.id]);
  useEffect(() => {
    let active = true;
    let syncing = false;
    const sync = async () => {
      if (busy || syncing) return;
      syncing = true;
      try {
        const [data, items] = await Promise.all([request<Index>(base), api.getDocuments(workspace.id)]);
        if (!active) return;
        setIndex(data);
        onRole(data.role);
        setDocs(items);
        if (source && !items.some((d) => d.id === source.doc.id)) {
          show(undefined);
          dialog.current?.close();
        }
        if (run && !data.runs.some((r) => r.id === run.id)) {
          setRun(undefined);
          say('Withheld · Source or workspace access changed.');
        }
      } catch {
        if (!active) return;
        setDocs([]);
        show(undefined);
        setRun(undefined);
        setIndex(undefined);
        say('Unable to confirm current access. Refresh to retry.');
      } finally {
        syncing = false;
      }
    };
    const timer = setInterval(sync, 15000);
    window.addEventListener('focus', sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [workspace.id, busy, run, source]);
  function inspect(doc: DocumentItem, anchor?: Anchor) {
    const citation = anchor
      ? {
          id: 'passage',
          document_id: doc.id,
          document_name: doc.name,
          page_number: anchor.page,
          chunk_id: '',
          quoted_text: anchor.quote,
          anchor,
        }
      : undefined;
    show({ doc, citation });
    dialog.current?.showModal();
  }
  const [pending, setPending] = useState<{ doc: DocumentItem; action: string; date: string }>();
  const confirmation = useRef<HTMLDialogElement>(null);
  function lifecycle(doc: DocumentItem, action: string) {
    setPending({ doc, action, date });
    confirmation.current?.showModal();
  }
  function confirmLifecycle() {
    if (!pending || busy || pending.doc.workspace_id !== workspace.id) return;
    const { doc: d, action, date } = pending;
    confirmation.current?.close();
    void perform(async () => {
      setRun(undefined);
      show(undefined);
      if (action === 'delete') await api.deleteDocument(d.id);
      else {
        await post('/documents/' + d.id + '/lifecycle', { action, endsOn: date });
        if (action === 'reindex') await api.finishProcessing(d.id);
      }
      await reload();
      refresh();
      say('Version updated.');
    });
  }
  const status = (r: Summary) => latest(r) ?? 'Pending';
  const queue =
    index?.runs.filter(
      (r) =>
        queueFilter === 'All' ||
        (queueFilter === 'Conflict' ? r.status === 'Conflict' : status(r) === queueFilter),
    ) || [];
  const visible = docs.filter((d) =>
    [d.collection, d.name, 'v' + d.revision, d.processing_status, d.effective_on, d.ends_on]
      .join(' ')
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <section className="controls">
      <div className="controlbar">
        <div>
          <small>
            {workspace.name} · {index?.role}
          </small>
          <h1>{tab==='Runs'?'Saved runs':tab==='Reviews'?'Review queue':tab==='Compare'?'Compare releases':tab==='Access'?'Workspace access':tab==='Versions'?'Version history':tab}</h1>
          {tab==='Versions'&&<p>Inspect each release and its effective period before changing its status.</p>}
          {tab==='Runs'&&<p>Revisit the answer and its sources. We check access again before export.</p>}
          {tab==='Reviews'&&<p>Make the call. Check each claim against the evidence saved with the run.</p>}
          {tab==='Compare'&&<p>Two versions. One place to see the difference.</p>}
        </div>
        <button
          onClick={() =>
            perform(async () => {
              setRun(undefined);
              setIndex(undefined);
              setDocs([]);
              show(undefined);
              dialog.current?.close();
              await reload();
              refresh();
            })
          }
        >
          Refresh
        </button>
      </div>
      <nav>
        {['Versions', 'Compare', 'Reviews', 'Runs', 'Access', ...(admin ? ['Evaluation'] : [])].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              view(t);
              say('');
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      <div role="status">{busy ? 'Working…' : notice}</div>
      {index && (
        <fieldset disabled={busy}>
          {['Compare', 'Versions'].includes(tab) && (
            <div className="grouping">
              <label>
                Record
                <select
                  value={record}
                  onChange={(e) => {
                    pick(e.target.value);
                    setRun(undefined);
                  }}
                >
                  <option value="">{tab === 'Versions' ? 'New record' : 'Latest record'}</option>
                  {records.map((d) => (
                    <option key={d.record_id} value={d.record_id}>
                      {d.name} · {d.record_id?.slice(0, 6)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tab === 'Compare' ? 'As of' : 'Effective or supersession date'}
                <input type="date" value={date} onChange={(e) => asOf(e.target.value)} />
              </label>
            </div>
          )}
          {tab === 'Versions' && (
            <>
              {admin && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const data = new FormData(form);
                    void perform(async () => {
                      const content = String(data.get('content') ?? '');
                      const title = String(data.get('title') ?? '').trim();
                      if (pasteText && (!content.trim() || !title)) throw Error('Enter a title and document text.');
                      const file = pasteText
                        ? new File([content], title.replace(/\.txt$/i, '') + '.txt', { type: 'text/plain' })
                        : data.get('file') as File;
                      if (!/\.(txt|pdf)$/i.test(file.name) || !file.size || file.size > 25 * 1024 * 1024)
                        throw Error('Choose a searchable PDF or UTF-8 TXT up to 25 MB.');
                      const d = await api.uploadDocument(
                        file,
                        workspace.id,
                        (d) => setDocs((list) => [d, ...list.filter((item) => item.id !== d.id)]),
                        {
                          recordId: record || undefined,
                          effectiveOn: date,
                          collection: String(data.get('collection')),
                        },
                      );
                      await reload();
                      refresh();
                      if (d.processing_status === 'failed')
                        throw Error(indexingMessage(d.processing_error));
                      pick(d.record_id!);
                      form.reset();
                      say('Version indexed. Check earlier validity periods before comparison.');
                    });
                  }}
                >
                  <label>
                    Collection
                    <input name="collection" defaultValue="General" required maxLength={80} />
                  </label>
                  <button type="button" onClick={() => setPasteText(!pasteText)}>
                    {pasteText ? 'Choose a file instead' : 'Paste text instead'}
                  </button>
                  {pasteText ? <>
                    <label>Document title<input name="title" required maxLength={120} /></label>
                    <label style={{flexBasis:'100%'}}>Document text<textarea name="content" rows={5} required /></label>
                  </> : <label>
                    Searchable PDF or UTF-8 TXT
                    <input type="file" required accept=".pdf,.txt" name="file" />
                  </label>}
                  <button className="primary">{record ? 'Add version' : 'Create record'}</button>
                </form>
              )}
              <input
                type="search"
                aria-label="Filter versions"
                value={filter}
                onChange={(e) => search(e.target.value)}
                placeholder="Filter by title, collection, date or status"
              />
              {!visible.length && <p>No matching versions.</p>}
              {visible.map((d) => (
                <article key={d.id} className="dm-release">
                  <small>Uploaded {new Date(d.created_at).toLocaleString()} · {d.ends_on && d.ends_on<=today() ? 'Superseded' : d.effective_on && d.effective_on>today() ? 'Scheduled' : d.processing_status==='ready' && d.effective_on ? 'In effect' : 'Check status'}</small>
                  <h2>
                    {d.name} · v{d.revision}
                  </h2>
                  <p>
                    {d.collection} · {d.processing_status} · {d.effective_on} →{' '}
                    {d.ends_on ? 'before ' + d.ends_on : 'open'} · {d.content_sha256?.slice(0, 12)}
                  </p>
                  {d.processing_error && <p>{indexingMessage(d.processing_error)}</p>}
                  <button onClick={() => pick(d.record_id!)}>Select record</button>
                  {d.processing_status === 'ready' && <button onClick={() => inspect(d)}>Inspect</button>}
                  {admin && (
                    <>
                      {!d.ends_on && <button onClick={() => lifecycle(d, 'supersede')}>Supersede</button>}
                      {d.content_sha256 && <button onClick={() => lifecycle(d, 'reindex')}>Reindex</button>}
                      <button onClick={() => lifecycle(d, 'revoke')}>Revoke</button>
                      <button onClick={() => lifecycle(d, 'delete')}>Delete</button>
                    </>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === 'Compare' && <>
            <div className="dm-compare">
              {docs.filter(d=>d.record_id===selected).sort((a,b)=>(a.revision??0)-(b.revision??0)).map(d=>
                <article key={d.id}><small>Version {d.revision} · {d.processing_status}</small>
                <h2>{d.name}</h2><p>{d.effective_on} → {d.ends_on||'Open'}</p>
                {d.processing_status==='ready' && <button onClick={()=>inspect(d)}>Inspect version</button>}</article>)}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const phrase = form.get('phrase'),
                  quantity = form.get('quantity') ? Number(form.get('quantity')) : undefined,
                  unit = form.get('unit');
                void perform(async () => {
                  setRun(undefined);
                  const saved = await post<Run>(base + '/runs', {
                    recordId: selected,
                    asOf: date,
                    phrase,
                    quantity,
                    unit,
                  });
                  setRun(saved);
                  await reload();
                  view('Reviews');
                });
              }}
            >
              <label>
                Find exact phrase across ready versions
                <input name="phrase" placeholder="Phrase to compare" required maxLength={150} />
              </label>
              <label>
                Optional quantity
                <input type="number" min={1} step={1} name="quantity" placeholder="e.g. 3" />
              </label>
              <label>
                Rate unit
                <input name="unit" placeholder="Unit in the source" />
              </label>
              <button className="primary" disabled={!selected}>
                Compare and save
              </button>
            </form>
          </>}
          {(tab === 'Reviews'||tab==='Runs') && (
            <>
              <h2>{tab==='Runs'?'Run history':queueFilter==='Pending'?'Needs a decision':'Review history'}</h2>
              <select
                aria-label="Filter queue"
                value={queueFilter}
                onChange={(e) => filterQueue(e.target.value)}
              >
                {['All', 'Pending', 'Needs review', 'Conflict', 'Approve', 'Reject'].map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
              {!!index.runs.length&&!queue.length&&<p>No runs match this filter.</p>}
              {!index.runs.length && <p>Use Compare to save an evidence run.</p>}
              <div className="queue">
                {queue.map((r) => (
                  <button
                    key={r.id}
                    aria-pressed={run?.id === r.id}
                    onClick={() =>
                      perform(async () => {
                        setRun(undefined);
                        setRun(await request('/runs/' + r.id));
                      })
                    }
                  >
                    {status(r)}{status(r) !== r.status ? ' · ' + r.status : ''} · {new Date(r.created_at).toLocaleString()}
                  </button>
                ))}
              </div>
              {run && (
                <article>
                  <small>
                    {run.snapshot.asOf} · {run.snapshot.phrase}
                  </small>
                  <h2>{run.stale ? 'Stale · Compare again' : run.snapshot.status}</h2>
                  <p>{run.snapshot.answer}</p>
                  {run.snapshot.calculation && <p>{run.snapshot.calculation.expression}</p>}
                  <div className="versions">
                    {run.snapshot.sources.map((s) => (
                      <article key={s.id}>
                        <b>
                          {s.name} · v{s.revision}
                        </b>
                        <p>
                          {s.effective_on} → {s.ends_on ?? 'open'}
                        </p>
                        {run.snapshot.anchors
                          .filter((a) => a.version === s.id)
                          .map((a) => (
                            <button
                              key={a.page + '-' + a.start}
                              onClick={() => {
                                const d = docs.find((d) => d.id === s.id);
                                if (d) inspect(d, a);
                                else say('Source unavailable');
                              }}
                            >
                              p. {a.page} · {a.quote}
                            </button>
                          ))}
                      </article>
                    ))}
                  </div>
                  {(index.role === 'admin' || index.role === 'reviewer') && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const body = Object.fromEntries(new FormData(form));
                        void perform(async () => {
                          setRun(await post('/runs/' + run.id + '/reviews', body));
                          form.reset();
                          await reload();
                        });
                      }}
                    >
                      <label>
                        Verdict
                        <select name="verdict">
                          <option>Needs review</option>
                          <option
                            disabled={run.stale || ['Conflict', 'Unsupported'].includes(run.snapshot.status)}
                          >
                            Approve
                          </option>
                          <option>Reject</option>
                        </select>
                      </label>
                      <label>
                        Rationale
                        <input name="rationale" required maxLength={2000} />
                      </label>
                      <button className="primary">Record decision</button>
                    </form>
                  )}
                  {run.review_events.map((event) => (
                    <p key={event.created_at}>
                      {event.verdict} · {event.rationale}
                      <br />
                      <small>
                        {event.reviewer} · {event.created_at}
                      </small>
                    </p>
                  ))}
                  {!run.stale && latest(run) === 'Approve' ? (
                    <button
                      onClick={() =>
                        perform(async () => {
                          const bundle = await request('/runs/' + run.id + '/export');
                          const link = document.createElement('a');
                          link.href = URL.createObjectURL(
                            new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }),
                          );
                          link.download = 'evidence-' + run.id + '.json';
                          link.click();
                          setTimeout(() => URL.revokeObjectURL(link.href), 2000);
                        })
                      }
                    >
                      Export evidence
                    </button>
                  ) : (
                    <p>Export requires current evidence and approval.</p>
                  )}
                </article>
              )}
            </>
          )}
          {tab === 'Evaluation' && admin && (
            <article>
              <h2>Frozen comparison checks</h2>
              <p>
                Six synthetic cases. These check exact matching and abstention. They do not measure Gemini or
                human semantic judgments.
              </p>
              <button onClick={() => perform(async () => report(await request(base + '/evaluate')))}>
                Run evaluation
              </button>
              {evaluation && (
                <>
                  <p>{evaluation.configuration}</p>
                  {Object.entries(evaluation.metrics).map(([k, v]) => (
                    <p key={k}>
                      {k} · <b>{v}</b>
                    </p>
                  ))}
                  {evaluation.outcomes.map((o) => (
                    <small key={o.category}>
                      {o.category} {o.passed ? '✓ passed' : '× failed'}　
                    </small>
                  ))}
                </>
              )}
            </article>
          )}
          {tab === 'Access' && (
            <>
              <h2>Workspace access</h2>
              <p>Your user ID · {userId}</p>
              <p>
                Requesters can read and submit evidence. Reviewers can also record decisions. The owner
                manages versions and access.
              </p>
              {admin && (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const body = Object.fromEntries(new FormData(e.currentTarget));
                      void perform(async () => {
                        await post(base + '/members', body);
                        await reload();
                        say('Access updated.');
                      });
                    }}
                  >
                    <label>
                      Registered user ID
                      <input name="memberId" required />
                    </label>
                    <label>
                      Role
                      <select name="role">
                        <option>requester</option>
                        <option>reviewer</option>
                      </select>
                    </label>
                    <button className="primary">Set access</button>
                  </form>
                  {index.members.map((m) => (
                    <article key={m.member_id}>
                      {m.member_id} · {m.role}{' '}
                      <button
                        onClick={() => {
                          if (confirm('Remove workspace access?'))
                            void perform(async () => {
                              await post(base + '/members', { memberId: m.member_id, role: 'remove' });
                              await reload();
                            });
                        }}
                      >
                        Remove
                      </button>
                    </article>
                  ))}
                </>
              )}
            </>
          )}
        </fieldset>
      )}
      <dialog ref={confirmation} aria-labelledby="version-action" onClose={() => setPending(undefined)}
        style={{ width: 'min(440px, 94vw)', height: 'auto', padding: '24px' }}>
        {pending && <>
          <h2 id="version-action">Confirm {pending.action}</h2>
          <p>{pending.doc.name} · v{pending.doc.revision}</p>
          <p className="my-4">{pending.action === 'supersede'
            ? 'Validity ends before ' + pending.date + '. Earlier comparisons will need a new review.'
            : pending.action === 'revoke'
              ? 'This permanently restricts the source and closes all workspace threads.'
              : pending.action === 'delete'
                ? 'This deletes the file and closes all workspace threads.'
                : 'This rebuilds the search index for this version.'}</p>
          <button autoFocus onClick={() => confirmation.current?.close()}>Cancel</button>
          <button className="primary" disabled={busy} onClick={confirmLifecycle}>Confirm {pending.action}</button>
        </>}
      </dialog>
      <dialog ref={dialog} onClose={() => show(undefined)}>
        <button onClick={() => dialog.current?.close()}>Close source</button>
        {source && (
          <DocumentReader
            key={source.doc.id}
            document={source.doc}
            initialPage={source.citation?.page_number}
            citation={source.citation}
          />
        )}
      </dialog>
    </section>
  );
}
