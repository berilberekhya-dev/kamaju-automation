export interface TimelineItem { title: string; note?: string; state: "done" | "pending" | "proc" | "fail" }

/** Vertical list of steps: round icons (check / empty / spinner) joined by a line, bold title, grey note. */
export function Timeline({ items, label = "Proses persetujuan" }: { items: TimelineItem[]; label?: string }) {
  return (
    <ol className="tl" aria-label={label}>
      {items.map((it, i) => (
        <li key={i} className={`tl-${it.state}`} aria-busy={it.state === "proc"}>
          <span className="tl-dot" aria-hidden>
            {it.state === "done" && <svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg>}
            {it.state === "fail" && <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg>}
          </span>
          <span className="tl-body">
            <b>{it.title}</b>
            {it.note && <span className="tl-note">{it.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
