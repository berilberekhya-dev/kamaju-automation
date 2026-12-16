"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface Row { code: string; type: "st" | "deklarasi"; status: string; nama: string; nrp: string; createdAt: string; next: string | null; done: number; total: number }
const TONE: Record<string, string> = { APPROVED: "ok", REJECTED: "bad", SUBMITTED: "warn" };

export function Dashboard() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tab, setTab] = useState<"all" | "st" | "deklarasi">("all");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch("/api/admin/records").then(async (r) => {
      const j = await r.json();
      if (!r.ok) setErr(j.error); else setRows(j);
    });
  }, []);
  const shown = (rows ?? []).filter((r) => (tab === "all" || r.type === tab) && (!q || `${r.code} ${r.nama} ${r.nrp}`.toLowerCase().includes(q.toLowerCase())));
  const pending = (rows ?? []).filter((r) => r.next && r.status !== "REJECTED").length;
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Dokumen masuk</h1>
        <div className="row">
          <Link className="btn sec sm" href="/admin/signatures">Tanda tangan</Link>
          <button className="btn sec sm" onClick={async () => { await fetch("/api/logout", { method: "POST" }); router.refresh(); }}>Keluar</button>
        </div>
      </div>
      <p className="sub">{rows ? `${pending} dokumen menunggu tindakan.` : "Memuat…"}</p>
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ marginBottom: 10 }}>
        {(["all", "st", "deklarasi"] as const).map((t) => (
          <button key={t} className={`btn sm ${tab === t ? "" : "sec"}`} onClick={() => setTab(t)}>{t === "all" ? "Semua" : t === "st" ? "Surat Tugas" : "Deklarasi"}</button>
        ))}
        <input type="text" placeholder="Cari kode / nama / NRP" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
      </div>
      <div className="card" style={{ padding: 6, overflowX: "auto" }}>
        <table className="t">
          <thead><tr><th>Kode</th><th>Nama</th><th>Status</th><th>Berikutnya</th><th>Masuk</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.code}>
                <td><Link href={`/admin/${r.code}`}>{r.code}</Link></td>
                <td>{r.nama}<div className="sub" style={{ margin: 0 }}>{r.nrp}</div></td>
                <td><span className={`badge ${TONE[r.status] ?? "warn"}`}>{r.status === "APPROVED" ? "Selesai" : r.status === "REJECTED" ? "Ditolak" : `${r.done}/${r.total}`}</span></td>
                <td>{r.status === "REJECTED" ? "—" : r.next ?? "—"}</td>
                <td>{new Date(r.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</td>
              </tr>
            ))}
            {rows && shown.length === 0 && <tr><td colSpan={5} className="sub">Belum ada dokumen.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
