"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { rupiah } from "@/lib/clientImage";
import { ask, type AskOptions } from "@/lib/ask";
import { cachedRec, fetchRec, refreshRows } from "@/lib/adminCache";
import { DetailSkeleton } from "@/components/Skeleton";
import { celebrate } from "@/lib/celebrate";
import { PdfPreview } from "@/components/PdfPreview";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What the screen will show once the server accepts the action, so the admin does not wait for it. */
function predict(rec: any, body: any) {
  const r = structuredClone(rec);
  const now = new Date().toISOString();
  if (body.action === "approve") {
    const s = r.chain.find((x: any) => x.step === body.step);
    if (s) { s.at = now; r.approvals[body.step] = { at: now }; }
  } else if (body.action === "undo") {
    const last = [...r.chain].reverse().find((x: any) => x.at);
    if (last) { last.at = null; delete r.approvals[last.step]; }
  } else {
    r.status = "REJECTED";
    r.rejectNote = body.note;
  }
  if (body.action !== "reject") {
    const n = r.chain.find((x: any) => !x.at);
    r.next = n ? { step: n.step, label: n.label } : null;
    r.status = !n ? "APPROVED" : r.chain.some((x: any) => x.at) ? "IN_PROGRESS" : "SUBMITTED";
  }
  return r;
}

export function Detail({ code }: { code: string }) {
  const [rec, setRec] = useState<any>(null);
  const [err, setErr] = useState("");
  const [rev, setRev] = useState(0);
  const [note, setNote] = useState("");
  const queue = useRef<Promise<void>>(Promise.resolve());
  const inflight = useRef(0);

  // the remembered copy (or the one a hovered list row already fetched) opens at once; the fresh one replaces it
  const load = useCallback(async () => {
    try { setRec(await fetchRec(code)); setErr(""); } catch (e) { if (!cachedRec(code)) setErr((e as Error).message); }
  }, [code]);
  useEffect(() => { const c = cachedRec(code); if (c) setRec(c); load(); }, [code, load]);

  // Optimistic: the screen changes right away, the request follows in order. If the server says no, go back and say why.
  function act(body: any) {
    setErr("");
    setRec((cur: any) => (cur ? predict(cur, body) : cur));
    if (body.action === "approve") celebrate("Disetujui");
    inflight.current++;
    queue.current = queue.current.then(async () => {
      try {
        const r = await fetch(`/api/admin/records/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json();
        if (!r.ok) setErr(j.error ?? "Gagal menyimpan");
      } catch { setErr("Tidak ada koneksi internet. Periksa status dokumen"); }
      if (--inflight.current === 0) { await load(); setRev((n) => n + 1); refreshRows().catch(() => {}); } // sync with the server, redraw the PDF
    });
  }
  const confirmAct = async (q: AskOptions, body: object) => { if (await ask(q)) act(body); };
  if (!rec) return err ? <div className="card err">{err} <Link href="/admin">Kembali</Link></div> : <DetailSkeleton />;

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
            <button className="btn ok" onClick={() => confirmAct({ title: "Pasang persetujuan?", message: `${rec.next.label}\nDokumen: ${rec.code} (${d.nama})\n\nTanda tangan ini akan tampil di PDF`, ok: "Pasang" }, { action: "approve", step: rec.next.step })}>
              Pasang: {rec.next.label}
            </button>
          )}
          {Object.keys(rec.approvals).length > 0 && !rec.purgedAt && (
            <button className="btn sec" onClick={() => confirmAct({ title: "Batalkan persetujuan terakhir?", message: `Tanda tangan terakhir akan dilepas dari PDF ${rec.code}`, ok: "Batalkan persetujuan", cancel: "Tidak", danger: true }, { action: "undo" })}>Batalkan persetujuan terakhir</button>
          )}
          <a className="btn" href={pdf} download={`${rec.code}.pdf`}>Unduh PDF{done ? "" : " (sementara)"}</a>
        </div>
        {!done && rec.status !== "REJECTED" && (
          <div className="row">
            <input type="text" placeholder="Alasan menolak / minta perbaikan" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
            <button className="btn bad sm" disabled={!note.trim()} onClick={() => confirmAct({ title: `Tolak ${rec.code}?`, message: `Alasan: ${note}\n\nAlasan ini terlihat oleh karyawan, dan karyawan perlu mengirim dokumen baru`, ok: "Tolak", danger: true }, { action: "reject", note })}>Tolak</button>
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
