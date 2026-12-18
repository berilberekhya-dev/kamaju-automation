"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { discard, pending, send, type Entry } from "@/lib/outbox";
import { cachedView, fetchView } from "@/lib/viewCache";
import { StatusSkeleton } from "./Skeleton";
import { CopyButton } from "./CopyButton";
import { WhatsAppButton } from "./WhatsAppButton";

interface View {
  code: string; type: "st" | "tum" | "deklarasi"; stCode?: string; status: string; nama: string; nrp: string; createdAt: string;
  steps: { step: string; label: string; done: boolean }[]; rejectNote?: string; canDownload: boolean;
}
const LABEL: Record<string, [string, string]> = {
  APPROVED: ["Disetujui lengkap", "ok"], REJECTED: ["Ditolak", "bad"],
};

export function StatusView({ type, code }: { type: "st" | "tum" | "deklarasi"; code: string }) {
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const [queued, setQueued] = useState<Entry | null>(null); // saved on this device, not yet confirmed by the server
  const [saving, setSaving] = useState(false);
  const isNew = useSearchParams().get("new") === "1";
  // show what this device saw last time at once, then refresh (stale-while-revalidate)
  const load = useCallback(() => {
    const c = cachedView(code);
    if (c) setView(c);
    fetchView(type, code).then(({ ok, json }) => {
      if (ok) { setView(json); setErr(""); } else if (!c) setErr(json.error ?? "Tidak ditemukan");
    }).catch(() => { if (!c) setErr("Gagal memuat"); });
  }, [type, code]);
  const save = useCallback(async () => {
    setSaving(true);
    const msg = await send(code);
    setSaving(false);
    if (!msg) { setQueued(null); const c = cachedView(code); if (c) setView(c); else load(); } else setQueued(pending(code));
  }, [code, load]);
  useEffect(() => {
    const e = pending(code);
    if (e) { setQueued(e); void save(); } else load();
  }, [code, load, save]);

  if (queued) {
    const title = type === "st" ? "Surat Tugas" : type === "tum" ? "Tambahan Uang Muka (TUM)" : "Deklarasi";
    return (
      <>
        <h1>{title}</h1>
        <div className="card">
          <div className="stack gap-1">
            <div className="sub">Kode dokumen</div>
            <div className="big">{code}</div>
            <div><CopyButton text={code} /></div>
            <p>{queued.nama} · NRP {queued.nrp}</p>
          </div>
          {saving || !queued.error
            ? <><span className="badge warn">Sedang disimpan…</span><p className="sub">Data aman di perangkat ini dan akan dikirim ulang otomatis bila gagal. Simpan kode di atas</p></>
            : <>
                <div className="notice bad" role="alert">Belum tersimpan di server: {queued.error}. Data Anda masih ada di perangkat ini</div>
                <div className="row">
                  {!queued.final && <button className="btn" onClick={save}>Coba lagi</button>}
                  <button className="btn sec" onClick={() => { if (confirm("Hapus data yang belum terkirim ini?")) { discard(code); setQueued(null); setErr("Data dihapus"); } }}>Hapus data</button>
                </div>
              </>}
        </div>
      </>
    );
  }
  if (err) return <div className="card"><b>{err}</b><p><Link href="/status">Coba kode lain</Link></p></div>;
  if (!view) return <StatusSkeleton />;
  const waiting = view.steps.find((s) => !s.done);
  const [text, tone] = LABEL[view.status] ?? [waiting ? `Menunggu: ${waiting.label}` : view.status, "warn"];
  const title = type === "st" ? "Surat Tugas" : type === "tum" ? "Tambahan Uang Muka (TUM)" : "Deklarasi";
  return (
    <>
      {isNew && (
        <div className="notice">
          <b>{title} terkirim.</b> <b>Simpan kode di bawah ini</b> (tekan &quot;Salin kode&quot;, lalu tempel di catatan atau chat Anda). Kode dipakai untuk cek status dan mengunduh PDF{type === "st" ? ", serta untuk membuat Tambahan Uang Muka (TUM) atau Deklarasi nanti" : ""}.
          <div style={{ marginTop: 8 }}>Jika suatu saat lupa kode, hubungi admin: <WhatsAppButton className="btn sec sm" message={`Halo {admin}, saya lupa kode ${title} saya. Mohon dibantu cek. Nama saya: ${view.nama}, NRP: ${view.nrp}`} /></div>
        </div>
      )}
      <h1>{title}</h1>
      {type === "tum" && <p className="sub">Uang muka tambahan jika uang muka ST tidak cukup</p>}
      <div className="card">
        <div className="stack gap-1">
          <div className="sub">Kode dokumen</div>
          <div className="big">{view.code}</div>
          <div><CopyButton text={view.code} /></div>
          <p>{view.nama} · NRP {view.nrp}{view.stCode ? <> · untuk ST <Link href={`/st/${view.stCode}`}>{view.stCode}</Link></> : null}</p>
        </div>
        <span className={`badge ${tone}`}>{text}</span>
        {view.rejectNote && <p className="err">Alasan penolakan: {view.rejectNote}</p>}
        <h2>Proses persetujuan</h2>
        <ul className="steps">
          <li className="done">Ditandatangani pelaksana tugas</li>
          {view.steps.map((s) => <li key={s.step} className={s.done ? "done" : ""}>{s.label}</li>)}
        </ul>
        <div className="row">
          {view.canDownload
            ? <a className="btn ok" href={`/api/${type}/${view.code}/pdf`} target="_blank" rel="noreferrer">Unduh PDF</a>
            : <span className="sub">PDF dapat diunduh setelah semua persetujuan selesai</span>}
          {type === "st" && view.canDownload && <Link className="btn sec" href={`/tum/new?st=${view.code}`}>Buat Tambahan Uang Muka</Link>}
          {type === "st" && view.canDownload && <Link className="btn sec" href={`/deklarasi/new?st=${view.code}`}>Buat Deklarasi</Link>}
        </div>
      </div>
    </>
  );
}
