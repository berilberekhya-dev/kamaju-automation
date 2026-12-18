"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { rupiah } from "@/lib/clientImage";
import { ask, type AskOptions } from "@/lib/ask";
import { celebrate } from "@/lib/celebrate";
import { PdfPreview } from "@/components/PdfPreview";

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
    if (!r.ok) setErr(j.error); else if ((body as { action?: string }).action === "approve") celebrate("Disetujui");
    await load();
    setRev((n) => n + 1);
    setBusy(false);
  }
  const confirmAct = async (q: AskOptions, body: object) => { if (await ask(q)) act(body); };
  if (!rec) return err ? <div className="card err">{err} <Link href="/admin">Kembali</Link></div> : <p className="sub">Memuat…</p>;

  const d = rec.data;
  const pdf = `/api/${rec.type}/${rec.code}/pdf`;
  const done = rec.status === "APPROVED";
  return (
    <>
      <h1>{rec.type === "st" ? "Surat Tugas" : rec.type === "tum" ? "Tambahan Uang Muka" : "Deklarasi"} · {rec.code}</h1>
      <p className="sub">{d.nama} · NRP {d.nrp} · {rec.type === "st" ? `${d.perusahaanTujuan} — ${d.daerahTujuan}` : rec.type === "tum" ? <>untuk ST <Link href={`/admin/${d.stCode}`}>{d.stCode}</Link> · nominal {rupiah(Object.values(d.estimasi as Record<string, number>).reduce((a, b) => a + b, 0))}</> : `ST ${d.stCode} · total ${rupiah(d.lines.reduce((a: number, l: any) => a + l.total, 0))}`}</p>

      <div className="card">
        <h2>Persetujuan</h2>
        <ul className="steps">
          <li className="done">Pelaksana tugas menandatangani</li>
          {rec.chain.map((s: any) => <li key={s.step} className={s.at ? "done" : ""}>{s.label}{s.at ? ` — ${new Date(s.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}` : ""}</li>)}
        </ul>
        {rec.status === "REJECTED" && <p className="err">Ditolak: {rec.rejectNote}</p>}
        {rec.purgedAt && <p className="sub">Foto dan lampiran asli sudah dihapus otomatis (lebih dari 30 hari). PDF final tetap tersimpan</p>}
        {err && <div className="notice bad" role="alert">{err}</div>}
        <div className="row">
          {rec.next && rec.status !== "REJECTED" && (
            <button className="btn ok" disabled={busy} onClick={() => confirmAct({ title: "Pasang persetujuan?", message: `${rec.next.label}\nDokumen: ${rec.code} (${d.nama})\n\nTanda tangan ini akan tampil di PDF`, ok: "Pasang" }, { action: "approve", step: rec.next.step })}>
              Pasang: {rec.next.label}
            </button>
          )}
          {Object.keys(rec.approvals).length > 0 && !rec.purgedAt && (
            <button className="btn sec" disabled={busy} onClick={() => confirmAct({ title: "Batalkan persetujuan terakhir?", message: `Tanda tangan terakhir akan dilepas dari PDF ${rec.code}`, ok: "Batalkan persetujuan", cancel: "Tidak", danger: true }, { action: "undo" })}>Batalkan persetujuan terakhir</button>
          )}
          <a className="btn" href={pdf} download={`${rec.code}.pdf`}>Unduh PDF{done ? "" : " (sementara)"}</a>
        </div>
        {!done && rec.status !== "REJECTED" && (
          <div className="row">
            <input type="text" placeholder="Alasan menolak / minta perbaikan" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
            <button className="btn bad sm" disabled={busy || !note.trim()} onClick={() => confirmAct({ title: `Tolak ${rec.code}?`, message: `Alasan: ${note}\n\nAlasan ini terlihat oleh karyawan, dan karyawan perlu mengirim dokumen baru`, ok: "Tolak", danger: true }, { action: "reject", note })}>Tolak</button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Pratinjau PDF</h2>
        <PdfPreview key={rev} src={`${pdf}?v=${rev}`} />
      </div>
    </>
  );
}
