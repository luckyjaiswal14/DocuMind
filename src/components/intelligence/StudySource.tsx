import { useRef, useState } from 'react';
import type { DocumentItem } from '../../types';
import { DocumentReader } from '../workspace/DocumentReader';

export function StudySource({ document, source, expanded }: {
  document: DocumentItem;
  source?: { pageNumber: number; excerpt?: string };
  expanded?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  if (!source?.excerpt) return null;
  return (
    <div className="mt-2 text-xs font-body leading-relaxed">
      <details open={expanded}>
        <summary className="cursor-pointer text-accent">Read source · p. {source.pageNumber}</summary>
        <blockquote className="mt-2 border-l-2 border-accent/40 pl-3 break-words">{source.excerpt}</blockquote>
      </details>
      <button type="button" className="mt-2 underline text-accent" onClick={() => {
        setOpen(true);
        dialog.current?.showModal();
      }}>Open page {source.pageNumber}</button>
      <dialog ref={dialog} aria-label="Source page" onClose={() => setOpen(false)}
        className="m-auto rounded-xl bg-surface text-white backdrop:bg-black/60"
        style={{width:'min(840px,94vw)',height:'90dvh',padding:0}}>
        <div className="flex flex-col h-full">
          <button className="self-end p-3 text-accent" type="button" onClick={() => dialog.current?.close()}>Back to analysis</button>
          <div className="min-h-0 flex-1">
            {open && <DocumentReader document={document} initialPage={source.pageNumber} excerpt={source.excerpt} />}
          </div>
        </div>
      </dialog>
    </div>
  );
}
