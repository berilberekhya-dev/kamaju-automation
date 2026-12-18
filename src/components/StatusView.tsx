"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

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
  const isNew = useSearchParams().get("new") === "1";
  useEffect(() => {
    fetch(`/api/${type}/${encodeURIComponent(code)}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? "Tidak ditemukan"); else setView(j);
    }).catch(() => setErr("Gagal memuat"));
  }, [type, code]);

  if (err) return <div className="card"><b>{err}</b><p><Link href="/status">Coba kode lain</Link></p></div>;
  if (!view) return <p className="sub">Memuat…</p>;
  const waiting = view.steps.find((s) => !s.done);
  const [text, tone] = LABEL[view.status] ?? [waiting ? `Menunggu: ${waiting.label}` : view.status, "warn"];
  const title = type === "st" ? "Surat Tugas" : type === "tum" ? "Tambahan Uang Muka (TUM)" : "Deklarasi";
  return (
    <>
      {isNew && (
        <div className="notice">
          <b>{title} terkirim.</b> Simpan kode di bawah ini — dipakai untuk cek status dan mengunduh PDF{type === "st" ? ", serta untuk membuat Tambahan Uang Muka (TUM) atau Deklarasi nanti" : ""}
        </div>
      )}
      <h1>{title}</h1>
      {type === "tum" && <p className="sub">Uang muka tambahan jika uang muka ST tidak cukup</p>}
      <div className="card">
        <div className="stack gap-1">
          <div className="sub">Kode dokumen</div>
          <div className="big">{view.code}</div>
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
