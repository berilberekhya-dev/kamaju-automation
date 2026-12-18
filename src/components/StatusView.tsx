"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { discard, pending, send, type Entry } from "@/lib/outbox";
import { cachedView, fetchView } from "@/lib/viewCache";
import { StatusSkeleton } from "./Skeleton";
import { CopyButton } from "./CopyButton";
import { Timeline, type TimelineItem } from "./Timeline";
import { fmtWhen } from "@/lib/format";
import { WhatsAppButton } from "./WhatsAppButton";

interface View {
  code: string; type: "st" | "tum" | "deklarasi"; stCode?: string; status: string; nama: string; nrp: string; createdAt: string;
  approvals?: Record<string, { at: string }>; steps: { step: string; label: string; done: boolean }[]; rejectNote?: string; canDownload: boolean;
}
const LABEL: Record<string, [string, string]> = {
  APPROVED: ["Disetujui lengkap", "ok"], REJECTED: ["Ditolak", "bad"],
};

function steps(view: View): TimelineItem[] {
  let blocked = false; // the first step not done yet is "waiting" (or rejected), the rest just wait
  return [
    { title: "Ditandatangani pelaksana tugas", note: `Ditandatangani ${fmtWhen(view.createdAt)}`, state: "done" },
    ...view.steps.map((s): TimelineItem => {
      if (s.done) {
        const at = view.approvals?.[s.step]?.at;
        return { title: s.label, note: at ? `Disetujui ${fmtWhen(at)}` : "Disetujui", state: "done" };
      }
      const first = !blocked;
      blocked = true;
      if (first && view.status === "REJECTED") return { title: s.label, note: "Ditolak", state: "fail" };
      return { title: s.label, note: first ? "Menunggu persetujuan" : undefined, state: "pending" };
    }),
  ];
}

export function StatusView({ type, code }: { type: "st" | "tum" | "deklarasi"; code: string }) {
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const [queued, setQueued] = useState<Entry | null>(null); // saved on this device, not yet confirmed by the server
  const [saving, setSaving] = useState(false);
  const [slow, setSlow] = useState(false);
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
  // while sending: ask before the tab is closed, and say so when it takes longer than usual
  useEffect(() => {
    if (!queued || queued.error && !saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const t = setTimeout(() => setSlow(true), 8000);
    addEventListener("beforeunload", warn);
    return () => { removeEventListener("beforeunload", warn); clearTimeout(t); setSlow(false); };
  }, [queued, saving]);
  useEffect(() => {
    const e = pending(code);
    if (e) { setQueued(e); void save(); } else load();
  }, [code, load, save]);

  if (queued) {
    const title = type === "st" ? "Surat Tugas" : type === "tum" ? "Tambahan Uang Muka (TUM)" : "Deklarasi";
    const working = saving || !queued.error;
    return (
      <>
        <h1>{title}</h1>
        {working && <div className="saving-warn" role="alert">Jangan tutup halaman ini dulu. {title} sedang dikirim, tunggu sampai muncul tanda selesai.</div>}
        <div className="card">
          <div className="stack gap-1">
            <div className="sub">Kode dokumen</div>
            <div className="big">{code}</div>
            <div><CopyButton text={code} /></div>
            <p>{queued.nama} · NRP {queued.nrp}</p>
          </div>
          <h2>Pengiriman</h2>
          <Timeline label="Pengiriman" items={[
            { title: "Data diterima di perangkat Anda", note: "Aman, tersimpan sementara di sini", state: "done" },
            working
              ? { title: "Mengirim ke server…", note: slow ? "Masih diproses, mohon tunggu sebentar. Jangan tutup halaman" : "Biasanya beberapa detik", state: "proc" }
              : { title: "Belum terkirim", note: queued.error, state: "fail" },
            { title: "Selesai: kode siap disimpan", state: "pending" },
          ]} />
          {!working && (
            <>
              <div className="notice bad" role="alert">Data Anda masih ada di perangkat ini dan tidak hilang. Simpan kode di atas.</div>
              <div className="row">
                {!queued.final && <button className="btn" onClick={save}>Coba lagi</button>}
                <button className="btn sec" onClick={() => { if (confirm("Hapus data yang belum terkirim ini?")) { discard(code); setQueued(null); setErr("Data dihapus"); } }}>Hapus data</button>
              </div>
            </>
          )}
          {working && <button className="btn" disabled title="Aktif setelah pengiriman selesai">Selesai</button>}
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
          <div style={{ marginTop: 8 }}>Jika suatu saat lupa kode, hubungi admin: <WhatsAppButton className="btn wa sm" message={`Halo {admin}, saya lupa kode ${title} saya. Mohon dibantu cek. Nama saya: ${view.nama}, NRP: ${view.nrp}`} /></div>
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
        <Timeline items={steps(view)} />
        <div className="row">
          {view.canDownload
            ? <a className="btn ok" href={`/api/${type}/${view.code}/pdf`} target="_blank" rel="noreferrer">Unduh PDF</a>
            : <span className="sub">PDF dapat diunduh setelah semua persetujuan selesai</span>}
          {type === "st" && view.canDownload && <Link className="btn sec" href={`/tum/new?st=${view.code}`}>Buat Tambahan Uang Muka</Link>}
          {type === "st" && view.canDownload && <Link className="btn sec" href={`/deklarasi/new?st=${view.code}`}>Buat Deklarasi</Link>}
        </div>
        {isNew && (
          <div className="stack gap-1">
            <p className="sub">Pastikan kode di atas sudah Anda salin atau catat, lalu tekan Selesai.</p>
            <Link className="btn" href="/">Selesai</Link>
          </div>
        )}
      </div>
    </>
  );
}
