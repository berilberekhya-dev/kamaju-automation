"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { rupiah } from "@/lib/clientImage";
import { ask, type AskOptions } from "@/lib/ask";
import { cachedRec, fetchRec, refreshRows } from "@/lib/adminCache";
import { DetailSkeleton, PdfSkeleton } from "@/components/Skeleton";
import { Timeline, type TimelineItem } from "@/components/Timeline";
import { fmtWhen } from "@/lib/format";
import { celebrate } from "@/lib/celebrate";
import { PdfPreview } from "@/components/PdfPreview";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function Detail({ code }: { code: string }) {
  const [rec, setRec] = useState<any>(null);
  const [err, setErr] = useState("");
  const [rev, setRev] = useState(0);
  const [note, setNote] = useState("");
  // which action the server is working on: shown as "Diproses" until it is really applied
  const [working, setWorking] = useState<{ what: "approve" | "undo" | "reject"; step?: string } | null>(null);

  // the remembered copy (or the one a hovered list row already fetched) opens at once; the fresh one replaces it
  const load = useCallback(async () => {
    try { setRec(await fetchRec(code)); setErr(""); } catch (e) { if (!cachedRec(code)) setErr((e as Error).message); }
  }, [code]);
  useEffect(() => { const c = cachedRec(code); if (c) setRec(c); load(); }, [code, load]);

  // Not optimistic: the step stays "Diproses" (spinner) and the PDF preview goes back to its skeleton until the server has applied it.
  async function act(body: any) {
    setErr("");
    setWorking({ what: body.action, step: body.step });
    let ok = false;
    try {
      const r = await fetch(`/api/admin/records/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (r.ok) ok = true; else setErr(j.error ?? "Gagal menyimpan");
    } catch { setErr("Tidak ada koneksi internet. Periksa status dokumen"); }
    await load();
    setRev((n) => n + 1); // draw the new PDF
    setWorking(null);
    refreshRows().catch(() => {});
    if (ok && body.action === "approve") celebrate("Disetujui");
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
        <Timeline items={[
          { title: "Pelaksana tugas menandatangani", note: `Ditandatangani ${fmtWhen(rec.createdAt)}`, state: "done" },
          ...(() => {
            const lastDone = rec.chain.filter((x: any) => x.at).at(-1)?.step;
            let blocked = false;
            return rec.chain.map((s: any): TimelineItem => {
              if (working && ((working.what === "approve" && working.step === s.step) || (working.what === "undo" && lastDone === s.step))) {
                blocked = true;
                return { title: s.label, note: working.what === "approve" ? "Diproses…" : "Dibatalkan…", state: "proc" };
              }
              if (s.at) return { title: s.label, note: `Disetujui ${fmtWhen(s.at)}`, state: "done" };
              const first = !blocked;
              blocked = true;
              if (first && rec.status === "REJECTED") return { title: s.label, note: "Ditolak", state: "fail" };
              return { title: s.label, note: first ? "Menunggu persetujuan" : undefined, state: "pending" };
            });
          })(),
        ]} />
        {working?.what === "reject" && <p className="sub proc-line"><span className="spin" /> Diproses…</p>}
        {rec.status === "REJECTED" && <p className="err">Ditolak: {rec.rejectNote}</p>}
        {rec.purgedAt && <p className="sub">Foto dan lampiran asli sudah dihapus otomatis (lebih dari 30 hari). PDF final tetap tersimpan</p>}
        {err && <div className="notice bad" role="alert">{err}</div>}
        <div className="row">
          {rec.next && rec.status !== "REJECTED" && (
            <button className="btn ok" disabled={!!working} onClick={() => confirmAct({ title: "Pasang persetujuan?", message: `${rec.next.label}\nDokumen: ${rec.code} (${d.nama})\n\nTanda tangan ini akan tampil di PDF`, ok: "Pasang" }, { action: "approve", step: rec.next.step })}>
              Pasang: {rec.next.label}
            </button>
          )}
          {Object.keys(rec.approvals).length > 0 && !rec.purgedAt && (
            <button className="btn sec" disabled={!!working} onClick={() => confirmAct({ title: "Batalkan persetujuan terakhir?", message: `Tanda tangan terakhir akan dilepas dari PDF ${rec.code}`, ok: "Batalkan persetujuan", cancel: "Tidak", danger: true }, { action: "undo" })}>Batalkan persetujuan terakhir</button>
          )}
          <a className="btn" href={pdf} download={`${rec.code}.pdf`}>Unduh PDF{done ? "" : " (sementara)"}</a>
        </div>
        {!done && rec.status !== "REJECTED" && (
          <div className="row">
            <input type="text" placeholder="Alasan menolak / minta perbaikan" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
            <button className="btn bad sm" disabled={!!working || !note.trim()} onClick={() => confirmAct({ title: `Tolak ${rec.code}?`, message: `Alasan: ${note}\n\nAlasan ini terlihat oleh karyawan, dan karyawan perlu mengirim dokumen baru`, ok: "Tolak", danger: true }, { action: "reject", note })}>Tolak</button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Pratinjau PDF</h2>
        {working ? <PdfSkeleton /> : <PdfPreview key={rev} src={`${pdf}?v=${rev}`} />}
      </div>
    </>
  );
}
