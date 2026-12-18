"use client";
import { useEffect, useRef, useState } from "react";
import { PdfSkeleton } from "./Skeleton";

// PDF bytes by URL, so a preview started early (row hover in the admin list) is ready when the page opens.
const bytes = new Map<string, Promise<ArrayBuffer>>();
export function prefetchPdf(src: string) {
  let p = bytes.get(src);
  if (!p) {
    if (bytes.size >= 8) bytes.delete(bytes.keys().next().value!);
    p = fetch(src, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); });
    p.catch(() => bytes.delete(src));
    bytes.set(src, p);
  }
  return p;
}
const loadPdfjs = () => import("pdfjs-dist").then((m) => {
  m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return m;
});

/** Shows a PDF as page images that fill the available width (phones included),
 *  instead of the browser's built-in viewer, which on mobile shows a tiny page or nothing. */
export function PdfPreview({ src, title = "Pratinjau PDF" }: { src: string; title?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [width, setWidth] = useState(0);

  // follow the container width (rotate phone, resize window)
  useEffect(() => {
    const el = box.current!;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(([e]) => {
      clearTimeout(t);
      const w = Math.round(e.contentRect.width);
      t = setTimeout(() => setWidth((old) => (Math.abs(old - w) > 8 ? w : old)), 150);
    });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, []);

  useEffect(() => {
    if (!width) return;
    let cancelled = false;
    const el = box.current!;
    (async () => {
      setState("loading");
      el.replaceChildren();
      try {
        // library and file load side by side; pages appear one by one as they are drawn
        const [pdfjs, buf] = await Promise.all([loadPdfjs(), prefetchPdf(src)]);
        const task = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }); // a copy: pdf.js hands its data to a worker
        const doc = await task.promise;
        const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width / base.width) * ratio });
          const c = document.createElement("canvas");
          c.width = Math.floor(vp.width);
          c.height = Math.floor(vp.height);
          c.setAttribute("aria-label", `${title}, halaman ${i} dari ${doc.numPages}`);
          c.setAttribute("role", "img");
          await page.render({ canvas: c, viewport: vp }).promise;
          if (cancelled) return;
          el.append(c);
          if (i === 1) setState("ok");
        }
        task.destroy();
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => { cancelled = true; };
  }, [src, width, title]);

  return (
    <div className="pdfprev">
      {state === "loading" && <PdfSkeleton />}
      {state === "error" && <p className="sub">Pratinjau tidak bisa ditampilkan. <a href={src} target="_blank" rel="noreferrer">Buka PDF</a></p>}
      <div ref={box} className="pdfprev-pages" hidden={state === "error"} />
    </div>
  );
}
