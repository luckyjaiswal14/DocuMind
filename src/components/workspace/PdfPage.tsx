import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { api } from '../../services/api';
import type { Anchor } from '../../evidence';
import { resolve } from '../../evidence';

export function PdfPage({
  id,
  page,
  zoom,
  text,
  anchor,
  hash,
  onRendered,
}: {
  id: string;
  page: number;
  zoom: number;
  text: string;
  anchor?: Anchor;
  hash?: string;
  onRendered?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Reader-local only. Destroy the worker and its bytes on version change or close.
  const loaded = useRef<import('pdfjs-dist').PDFDocumentLoadingTask | null>(null);
  useLayoutEffect(() => () => {
    void loaded.current?.destroy();
    loaded.current = null;
  }, [id, hash]);
  const [status, setStatus] = useState('Loading original…');
  // Center after the canvas and caption have their final dimensions, before paint.
  useLayoutEffect(() => {
    if (status !== 'Loading original…' && anchor?.page === page) onRendered?.();
  }, [status, anchor, page, onRendered]);
  useEffect(() => {
    let closed = false;
    setStatus('Loading original…');
    const abort = new AbortController();

    const show = async () => {
      const [pdf, url] = await Promise.all([import('pdfjs-dist'), api.getDocumentDownloadUrl(id)]);
      if (closed) return;
      pdf.GlobalWorkerOptions.workerSrc = worker;
      // Recheck authorization even on a warm page change. Never persist signed URLs.
      if (!loaded.current) {
        const response = await fetch(url, { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(30000)]), cache: 'no-store' });
        if (!response.ok) throw Error();
        const data = await response.arrayBuffer();
        if (hash) {
          const bytes = await crypto.subtle.digest('SHA-256', data);
          if (Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('') !== hash)
            throw Error();
        }
        if (closed) return;
        const task = pdf.getDocument({ data, isEvalSupported: false });
        loaded.current = task;
      }
      const source = await loaded.current.promise;
      if (closed) return;
      const sheet = await source.getPage(page);
      const el = canvas.current;
      if (!el || closed) return;
      const base = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({
        scale: Math.min((2 * zoom) / 100, 3000 / Math.max(base.width, base.height)),
      });
      const buffer = document.createElement('canvas');
      buffer.width = viewport.width;
      buffer.height = viewport.height;
      await sheet.render({ canvas: buffer, viewport }).promise;
      let label = 'Original PDF';
      if (anchor && anchor.page === page && resolve([{ version: id, page, text }], anchor)) {
        const items = (await sheet.getTextContent()).items.filter((item) => 'str' in item);
        const compact = (s: string) => s.replace(/\s/gu, '');
        const stream = items.map((i) => compact(i.str)).join('');
        label = 'Exact passage in extracted text below';
        if (stream === compact(text)) {
          const from = compact(text.slice(0, anchor.start)).length,
            to = from + compact(anchor.quote).length;
          const ctx = buffer.getContext('2d')!;
          let cursor = 0;
          for (const item of items) {
            const n = compact(item.str).length;
            if (n && cursor < to && cursor + n > from) {
              const [a, b, , , x, y] = pdf.Util.transform(viewport.transform, item.transform);
              ctx.save();
              ctx.translate(x, y);
              ctx.rotate(Math.atan2(b, a));
              ctx.fillStyle = 'rgba(137,92,245,.27)';
              ctx.fillRect(
                0,
                -item.height * viewport.scale,
                item.width * viewport.scale,
                item.height * viewport.scale * 1.22,
              );
              ctx.restore();
              label = 'Matching PDF text blocks · exact wording below';
            }
            cursor += n;
          }
        }
      }
      if (closed) return;
      el.width = buffer.width;
      el.height = buffer.height;
      el.getContext('2d')!.drawImage(buffer, 0, 0);
      setStatus(label);
    };
    show().catch(() => {
      if (closed) return;
      void loaded.current?.destroy();
      loaded.current = null;
      setStatus('Original unavailable or fingerprint mismatch.');
    });
    return () => {
      closed = true;
      abort.abort();

    };
  }, [id, page, zoom, text, anchor, hash, onRendered]);
  return (
    <figure style={{ overflow: 'auto' }}>
      <canvas key={[id,page,zoom,anchor?.start].join('/')} aria-label={'PDF page ' + page} ref={canvas} style={{ display: status.startsWith('Original unavailable') ? 'none' : 'block', width: zoom + '%', maxWidth: 'none' }} />
      <figcaption className="my-3 text-xs">{status}</figcaption>
    </figure>
  );
}
