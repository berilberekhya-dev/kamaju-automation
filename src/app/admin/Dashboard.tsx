"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ask } from "@/lib/ask";
import { DocListSkeleton } from "@/components/Skeleton";
import { prefetchPdf } from "@/components/PdfPreview";
import { cachedRows, clearRows, fetchRec, refreshRows, type Row } from "@/lib/adminCache";

type Tab = "todo" | "all" | "st" | "tum" | "deklarasi";
const TABS: { key: Tab; label: string }[] = [
  { key: "todo", label: "Perlu tindakan" },
  { key: "all", label: "Semua" },
  { key: "st", label: "Surat Tugas" },
  { key: "tum", label: "TUM" },
  { key: "deklarasi", label: "Deklarasi" },
];
const isTodo = (r: Row) => !!r.next && r.status !== "REJECTED";

/** "18 Des 08.58" (the year only when it isn't this year) */
function shortDate(iso: string) {
  const d = new Date(iso);
  const tz = "Asia/Jakarta";
  const year = (x: Date) => x.toLocaleString("id-ID", { timeZone: tz, year: "numeric" });
  const day = d.toLocaleString("id-ID", { timeZone: tz, day: "numeric", month: "short", ...(year(d) !== year(new Date()) ? { year: "numeric" } : {}) });
  const time = d.toLocaleString("id-ID", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  return `${day} ${time}`;
}

function pill(r: Row): [string, string] {
  if (r.status === "APPROVED") return ["Selesai", "ok"];
  if (r.status === "REJECTED") return ["Ditolak", "bad"];
  return [`Proses ${r.done}/${r.total}`, "warn"];
}

/** The detail page and its PDF preview start loading when a row is touched. */
const warm = (r: Row) => { fetchRec(r.code).catch(() => {}); prefetchPdf(`/api/${r.type}/${r.code}/pdf?v=0`).catch(() => {}); };

export function Dashboard() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  // stale-while-revalidate: show the remembered list at once, then refresh it (also on return to the tab, and every minute)
  useEffect(() => {
    const c = cachedRows();
    if (c) setRows(c);
    const go = () => refreshRows().then((r) => { setRows(r); setErr(""); }).catch((e: Error) => { if (!cachedRows()) setErr(e.message); });
    go();
    const t = setInterval(go, 60_000);
    const vis = () => { if (document.visibilityState === "visible") go(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, []);
  const all = rows ?? [];
  const count = (t: Tab) => all.filter((r) => (t === "all" ? true : t === "todo" ? isTodo(r) : r.type === t)).length;
  const needle = q.trim().toLowerCase();
  const shown = all.filter((r) => (tab === "all" || (tab === "todo" ? isTodo(r) : r.type === tab)) && (!needle || `${r.code} ${r.nama} ${r.nrp}`.toLowerCase().includes(needle)));

  return (
    <>
      <div className="dash-head">
        <h1>Dokumen masuk</h1>
        <div className="row">
          <Link className="btn sec sm" href="/admin/signatures">Penanggung jawab</Link>
          <button className="btn sec sm" onClick={async () => { if (!(await ask({ title: "Keluar dari admin?", message: "Anda perlu memasukkan password lagi untuk masuk", ok: "Keluar" }))) return; await fetch("/api/logout", { method: "POST" }); clearRows(); router.refresh(); }}>Keluar</button>
        </div>
      </div>
      {err && <div className="err">{err}</div>}

      <div className="chips" role="tablist" aria-label="Saring dokumen">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`chip ${tab === t.key ? "on" : ""}`} onClick={() => setTab(t.key)}>
            {t.label}{rows ? <span className="n">{count(t.key)}</span> : null}
          </button>
        ))}
      </div>
      <input type="text" className="dash-search" placeholder="Cari kode, nama, atau NRP" value={q} onChange={(e) => setQ(e.target.value)} />

      <div className="card doclist">
        {!rows && !err && <DocListSkeleton />}
        {rows && shown.length === 0 && <p className="sub empty">{tab === "todo" && !needle ? "Tidak ada yang perlu ditindak" : "Tidak ada dokumen"}</p>}
        {shown.map((r) => {
          const [label, tone] = pill(r);
          return (
            <Link key={r.code} href={`/admin/${r.code}`} className="docrow" onPointerEnter={() => warm(r)} onTouchStart={() => warm(r)}>
              <div className="l1">
                <span className="code">{r.code}</span>
                <span className={`badge ${tone}`}>{label}</span>
              </div>
              <div className="nm">{r.nama}</div>
              <div className="l3">
                <span>{isTodo(r) ? `Berikutnya: ${r.next}` : `NRP ${r.nrp}`}</span>
                <span className="dt">{shortDate(r.createdAt)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
