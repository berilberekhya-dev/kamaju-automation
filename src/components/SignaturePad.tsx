"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

export interface SignaturePadHandle {
  /** PNG data URL cropped to the strokes (transparent background), or null when empty. */
  toDataUrl(): string | null;
  clear(): void;
  isEmpty(): boolean;
}

export const SignaturePad = forwardRef<SignaturePadHandle, { onChange?: (empty: boolean) => void; className?: string; hint?: string }>(function SignaturePad({ onChange, className, hint }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);
  const emptyRef = useRef(true);

  useEffect(() => {
    const c = canvas.current!;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const snapshot = emptyRef.current ? null : c.toDataURL();
      c.width = c.clientWidth * ratio;
      c.height = c.clientHeight * ratio;
      const ctx = c.getContext("2d")!;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0a1f66";
      if (snapshot) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, c.clientWidth, c.clientHeight);
        img.src = snapshot;
      }
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const mark = (isEmpty: boolean) => {
    emptyRef.current = isEmpty;
    setEmpty(isEmpty);
    onChange?.(isEmpty);
  };

  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    mark(true);
  };

  useImperativeHandle(ref, () => ({
    isEmpty: () => emptyRef.current,
    clear,
    toDataUrl() {
      if (emptyRef.current) return null;
      const c = canvas.current!;
      const ctx = c.getContext("2d")!;
      const { width: w, height: h } = c;
      const data = ctx.getImageData(0, 0, w, h).data;
      let minX = w, minY = h, maxX = 0, maxY = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 8) {
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      if (maxX <= minX) return null;
      const pad = 6;
      minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(w, maxX + pad); maxY = Math.min(h, maxY + pad);
      const out = document.createElement("canvas");
      // cap the width so the PNG stays small
      const scale = Math.min(1, 700 / (maxX - minX));
      out.width = Math.round((maxX - minX) * scale);
      out.height = Math.round((maxY - minY) * scale);
      out.getContext("2d")!.drawImage(c, minX, minY, maxX - minX, maxY - minY, 0, 0, out.width, out.height);
      return out.toDataURL("image/png");
    },
  }));

  return (
    <div className="stack gap-2">
      <canvas
        ref={canvas}
        className={className ? `sig ${className}` : "sig"}
        aria-label="Area tanda tangan"
        onPointerDown={(e) => {
          e.preventDefault();
          canvas.current!.setPointerCapture(e.pointerId);
          drawing.current = true;
          last.current = pos(e);
          const ctx = canvas.current!.getContext("2d")!;
          ctx.beginPath(); ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2); ctx.fill();
          if (emptyRef.current) mark(false);
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return;
          const p = pos(e);
          const ctx = canvas.current!.getContext("2d")!;
          ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
          last.current = p;
        }}
        onPointerUp={() => { drawing.current = false; last.current = null; }}
        onPointerCancel={() => { drawing.current = false; last.current = null; }}
      />
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">{empty ? hint ?? "Tanda tangan di dalam kotak di atas" : "Tanda tangan terisi"}</span>
        <button type="button" className="btn sec sm" onClick={clear}>Hapus</button>
      </div>
    </div>
  );
});
