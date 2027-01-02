import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Files, MessagesSquare, ListChecks, Loader, FileText, Plus, Upload } from 'lucide-react';
import type { Workspace, Conversation, DocumentItem } from '../../types';
import { request } from '../../services/api';
import type { ActiveTab } from '../layout/Sidebar';
import { StatusBadge } from '../ui/StatusBadge';

type Run = { id:string; created_at:string; status:string; review_events:{created_at:string; verdict:string}[] };
interface Props {
  workspace: Workspace;
  documents: DocumentItem[];
  threads: Conversation[];
  navigate: (tab: ActiveTab) => void;
  onUpload?: () => void;
  onCreateWorkspace: () => void;
  onAskAI: () => void;
  onOpenConversation: (id: string) => void;
  onOpen: (doc:DocumentItem) => void;
  activity?: boolean;
}
const stamp = (s:string) => new Date(s).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
export function DashboardHome({workspace,documents,threads,navigate,onUpload,onCreateWorkspace,onAskAI,onOpenConversation,onOpen,activity}:Props) {
  const [runs,setRuns] = useState<Run[]>();
  const [error,fail] = useState(false);
  const [refresh,retry] = useState(0);
  const [kind,filter] = useState('All activity');
  const [query,search] = useState('');
  useEffect(()=>{
    const controller = new AbortController();
    fail(false);
    request<{runs:Run[]}>('/controls/'+workspace.id,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setRuns(data.runs)})
      .catch(()=>{if(!controller.signal.aborted)fail(true)});
    return ()=>controller.abort();
  },[workspace.id,refresh]);
  const recent = useMemo(()=>[...documents].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)),[documents]);
  const events = useMemo(()=>[
    ...documents.map(d=>({kind:'Documents',at:d.created_at,title:'Uploaded · '+d.name,detail:d.revision?'Version '+d.revision:d.file_type.toUpperCase(),open:()=>d.processing_status==='ready'?onOpen(d):navigate('documents')})),
    ...threads.map(c=>({kind:'Conversations',at:c.updated_at,title:c.title,detail:'Conversation updated',open:()=>onOpenConversation(c.id)})),
    ...(runs??[]).flatMap(r=>[
      {kind:'Runs',at:r.created_at,title:'Evidence saved · '+r.status,detail:'Run '+r.id.slice(0,8),open:()=>navigate('runs')},
      ...r.review_events.map(e=>({kind:'Reviews',at:e.created_at,title:'Decision · '+e.verdict,detail:'Run '+r.id.slice(0,8),open:()=>navigate('runs')}))
    ])
  ].sort((a,b)=>b.at.localeCompare(a.at)),[documents,threads,runs,onOpen,navigate,onOpenConversation]);
  const visible = events.filter(e=>(kind==='All activity'||e.kind===kind)&&(e.title+' '+e.detail).toLowerCase().includes(query.trim().toLowerCase()));
  const timeline = (activity?visible:events.slice(0,5));
  const feed = <div className="dm-list">
    {error && <button onClick={()=>retry(n=>n+1)}>Review history unavailable. Retry</button>}
    {!timeline.length && <p role="status">{runs||error?'No matching activity.':'Loading activity…'}</p>}
    {timeline.map((e,i)=><button key={i} onClick={e.open}>
      <span className="dm-event"><b>{e.title}</b><small>{e.detail}</small></span>
      <time dateTime={e.at}>{stamp(e.at)}</time>
    </button>)}
  </div>;
  if(activity)return <section className="overview dm-overview">
    <span className="eyebrow">{workspace.name}</span><h1>Activity</h1>
    <p>Uploads, latest thread updates and decisions from the 100 most recent visible runs.</p>
    <div className="dm-filters">
      <input type="search" placeholder="Search activity" aria-label="Search activity" value={query} onChange={e=>search(e.target.value)}/>
      <select aria-label="Activity type" value={kind} onChange={e=>filter(e.target.value)}>
        {['All activity','Documents','Conversations','Runs','Reviews'].map(k=><option key={k}>{k}</option>)}
      </select>
    </div>{feed}
  </section>;
  const pending = runs?.filter(r=>!r.review_events.length);
  const processing = documents.filter(d=>!['ready','failed'].includes(d.processing_status)).length;
  const failed = documents.filter(d=>d.processing_status==='failed').length;
  const metrics = [
    {label:'Documents',value:new Set(documents.map(d=>d.record_id||d.id)).size,hint:documents.length+' versions',target:'documents',Icon:Files},
    {label:'Processing',value:processing,hint:failed?failed+' failed':'No indexing failures',target:'documents',Icon:Loader},
    {label:'Pending reviews',value:pending?.length??'—',hint:pending?pending.filter(r=>r.status==='Conflict').length+' unresolved conflicts':error?'Unavailable':'Checking…',target:'review',Icon:ListChecks},
    {label:'Conversations',value:threads.length,hint:'Recent threads',target:'chat',Icon:MessagesSquare}
  ] as const;
  return <section className="overview dm-overview">
    <div className="dm-heading"><div><span className="eyebrow">Workspace overview</span>
      <h1>{workspace.name}</h1><p>From question to proof. See what changed and what needs review.</p></div>
      <div className="flex gap-2 flex-wrap">
        <button className="outline" onClick={onCreateWorkspace}><Plus size={16}/>New workspace</button>
        {onUpload&&<button className="solid" onClick={onUpload}><Upload size={16}/>Upload files</button>}
      </div>
    </div>
    <div className="metrics">{metrics.map(({Icon,label,hint,value,target})=><button key={label} onClick={()=>navigate(target)}>
      <span><Icon size={16}/>{label}</span><strong>{value}</strong><small>{hint}</small>
    </button>)}</div>
    <div className="dm-section"><h2>Recent documents</h2><button onClick={()=>navigate('documents')}>View library <ArrowUpRight size={14}/></button></div>
    <div className="dm-table"><table><thead><tr><th>Document</th><th>Version</th><th>Effective</th><th>Status</th><th>Updated</th></tr></thead>
      <tbody>{recent.slice(0,4).map(d=><tr key={d.id}>
        <td><button onClick={()=>d.processing_status==='ready'?onOpen(d):navigate('documents')}><FileText size={17}/><span>{d.name}</span><small>{d.file_type.toUpperCase()}</small></button></td>
        <td data-label="Version">{d.revision?'v'+d.revision:'—'}</td><td data-label="Effective">{d.effective_on||'—'}</td><td data-label="Status"><StatusBadge doc={d}/></td><td data-label="Updated">{stamp(d.updated_at)}</td>
      </tr>)}</tbody></table>
      {!documents.length&&<p>{onUpload?'Upload your first searchable PDF or text file.':'No documents are available in this workspace.'}</p>}
    </div>
    <div className="dm-columns"><section><div className="dm-section"><h2>Conversations</h2><button onClick={onAskAI}><Plus size={15}/>Ask a question</button></div>
      <div className="dm-list">{threads.slice(0,5).map(c=><button key={c.id} onClick={()=>onOpenConversation(c.id)}>
        <span><b>{c.title}</b><small>{c.last_message_preview||stamp(c.updated_at)}</small></span><ArrowUpRight size={16}/></button>)}
        {!threads.length&&<p>Your questions and sources will appear here.</p>}</div></section>
      <section><div className="dm-section"><h2>Recent activity</h2><button onClick={()=>navigate('activity')}>View all <ArrowUpRight size={14}/></button></div>{feed}</section>
    </div>
  </section>;
}
