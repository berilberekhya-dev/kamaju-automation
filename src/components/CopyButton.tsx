"use client";
import { useRef, useState } from "react";

/** Copies `text` and says so for two seconds ("Tersalin"). Works without the clipboard API too. */
export function CopyButton({ text, label = "Salin kode" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const a = Object.assign(document.createElement("textarea"), { value: text });
      a.style.position = "fixed"; a.style.opacity = "0";
      document.body.append(a); a.select(); document.execCommand("copy"); a.remove();
    }
    setDone(true);
    clearTimeout(t.current);
    t.current = setTimeout(() => setDone(false), 2000);
  }
  return (
    <button type="button" className={`btn sm ${done ? "ok" : "sec"}`} onClick={copy} aria-live="polite">
      {done ? "✓ Tersalin" : label}
    </button>
  );
}
