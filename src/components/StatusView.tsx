"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

interface View {
  code: string; type: "st" | "deklarasi"; status: string; nama: string; nrp: string; createdAt: string;
  steps: { step: string; label: string; done: boolean }[]; rejectNote?: string; canDownload: boolean;
}
const LABEL: Record<string, [string, string]> = {
  SUBMITTED: ["Menunggu pemeriksaan", "warn"], SPV_OK: ["Sudah diparaf SPV, menunggu Edy Saputra", "warn"],
  MAULYNA_OK: ["Sudah diperiksa Maulyna, menunggu Andi Wijaya", "warn"], ANDI_OK: ["Sudah diperiksa Andi, menunggu Edy Saputra", "warn"],
  APPROVED: ["Disetujui lengkap", "ok"], REJECTED: ["Ditolak", "bad"],
};

export function StatusView({ type, code }: { type: "st" | "deklarasi"; code: string }) {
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
  const [text, tone] = LABEL[view.status] ?? [view.status, ""];
  const title = type === "st" ? "Surat Tugas" : "Deklarasi";
  return (
    <>
      {isNew && (
        <div className="notice" style={{ marginBottom: 12 }}>
          <b>{title} terkirim.</b> Simpan kode di bawah ini — dipakai untuk cek status dan mengunduh PDF{type === "st" ? ", serta untuk membuat Deklarasi nanti." : "."}
        </div>
      )}
      <h1>{title}</h1>
      <div className="card">
        <div className="sub" style={{ margin: 0 }}>Kode dokumen</div>
        <div className="big">{view.code}</div>
        <p style={{ margin: "8px 0" }}>{view.nama} · NRP {view.nrp}</p>
        <span className={`badge ${tone}`}>{text}</span>
        {view.rejectNote && <p className="err">Alasan penolakan: {view.rejectNote}</p>}
        <h2 style={{ marginTop: 16 }}>Proses persetujuan</h2>
        <ul className="steps">
          <li className="done">Ditandatangani pelaksana tugas</li>
          {view.steps.map((s) => <li key={s.step} className={s.done ? "done" : ""}>{s.label}</li>)}
        </ul>
        <div className="row" style={{ marginTop: 14 }}>
          {view.canDownload
            ? <a className="btn ok" href={`/api/${type}/${view.code}/pdf`} target="_blank" rel="noreferrer">Unduh PDF</a>
            : <span className="sub" style={{ margin: 0 }}>PDF dapat diunduh setelah semua persetujuan selesai.</span>}
          {type === "st" && view.canDownload && <Link className="btn sec" href={`/deklarasi/new?st=${view.code}`}>Buat Deklarasi</Link>}
        </div>
      </div>
    </>
  );
}
