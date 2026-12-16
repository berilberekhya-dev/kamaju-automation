"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { rupiah } from "@/lib/clientImage";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function Detail({ code }: { code: string }) {
  const [rec, setRec] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState(0);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/records/${code}`);
    const j = await r.json();
    if (!r.ok) setErr(j.error); else setRec(j);
  }, [code]);
  useEffect(() => { load(); }, [load]);

  async function act(body: object) {
    setBusy(true); setErr("");
    const r = await fetch(`/api/admin/records/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) setErr(j.error);
    await load();
    setRev((n) => n + 1);
    setBusy(false);
  }
  if (!rec) return err ? <div className="card err">{err} <Link href="/admin">Kembali</Link></div> : <p className="sub">Memuat…</p>;

  const d = rec.data;
  const pdf = `/api/${rec.type}/${rec.code}/pdf`;
  const done = rec.status === "APPROVED";
  return (
    <>
      <p><Link href="/admin">← Semua dokumen</Link></p>
      <h1>{rec.type === "st" ? "Surat Tugas" : "Deklarasi"} {rec.code}</h1>
      <p className="sub">{d.nama} · NRP {d.nrp} · {rec.type === "st" ? `${d.perusahaanTujuan} — ${d.daerahTujuan}` : `ST ${d.stCode} · total ${rupiah(d.lines.reduce((a: number, l: any) => a + l.total, 0))}`}</p>

      <div className="card">
        <h2>Persetujuan</h2>
        <ul className="steps">
          <li className="done">Pelaksana tugas menandatangani</li>
          {rec.chain.map((s: any) => <li key={s.step} className={s.at ? "done" : ""}>{s.label}{s.at ? ` — ${new Date(s.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}` : ""}</li>)}
        </ul>
        {rec.status === "REJECTED" && <p className="err">Ditolak: {rec.rejectNote}</p>}
        {err && <div className="err" style={{ margin: "6px 0" }}>{err}</div>}
        <div className="row" style={{ marginTop: 10 }}>
          {rec.next && rec.status !== "REJECTED" && (
            <button className="btn ok" disabled={busy} onClick={() => act({ action: "approve", step: rec.next.step })}>
              Pasang: {rec.next.label}
            </button>
          )}
          {Object.keys(rec.approvals).length > 0 && (
            <button className="btn sec" disabled={busy} onClick={() => confirm("Batalkan persetujuan terakhir?") && act({ action: "undo" })}>Batalkan persetujuan terakhir</button>
          )}
          <a className="btn" href={pdf} download={`${rec.code}.pdf`}>Unduh PDF{done ? "" : " (sementara)"}</a>
        </div>
        {!done && rec.status !== "REJECTED" && (
          <div className="row" style={{ marginTop: 12 }}>
            <input type="text" placeholder="Alasan menolak / minta perbaikan" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
            <button className="btn bad sm" disabled={busy || !note.trim()} onClick={() => act({ action: "reject", note })}>Tolak</button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Pratinjau PDF</h2>
        <iframe key={rev} className="pdf" src={`${pdf}?v=${rev}`} title="Pratinjau PDF" />
      </div>
    </>
  );
}
