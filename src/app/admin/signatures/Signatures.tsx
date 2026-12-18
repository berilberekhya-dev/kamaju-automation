"use client";
import Link from "next/link";
import { Field } from "@/components/Field";
import { useEffect, useRef, useState } from "react";
import type { SignerRole } from "@/lib/types";
import { ask } from "@/lib/ask";
import { signatureFromFile } from "@/lib/clientImage";
import { SignaturePad, SignaturePadHandle } from "@/components/SignaturePad";
import { SignersSkeleton } from "@/components/Skeleton";
import { PdfPreview } from "@/components/PdfPreview";

interface Row {
  role: SignerRole; title: string; uses: string; paraf: boolean;
  name: string; phone?: string; hasSignature: boolean; hasParaf: boolean; updatedAt: string | null; version: string;
}
type Kind = "signature" | "paraf";
const KIND_LABEL: Record<Kind, string> = { signature: "Tanda tangan", paraf: "Paraf" };

/** Admin menu "Penanggung jawab": who fills each signing role, as a package of name +
 *  signature (+ paraf for the SPV). Changes apply to documents stamped from now on. */
export function Signatures() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState<SignerRole | null>(null);
  const [preview, setPreview] = useState<"st" | "tum" | "deklarasi" | null>(null);
  const load = () => fetch("/api/admin/signers").then((r) => r.json()).then(setRows);
  useEffect(() => { load(); }, []);

  return (
    <>
      <div className="dash-head">
        <h1>Penanggung jawab &amp; tanda tangan</h1>
        <Link className="btn sec sm" href="/admin">Kembali ke dokumen</Link>
      </div>
      <p className="sub">
        Atur siapa yang menandatangani dokumen. Setiap orang adalah satu paket: nama + tanda tangan (SPV juga paraf).
        Jika ada pergantian staf, cukup ubah di sini. Dokumen yang sudah ditandatangani tetap memakai nama dan tanda tangan lama;
        orang baru dipakai untuk persetujuan berikutnya
      </p>
      {msg && <div className="notice" role="status">{msg}</div>}
      {!rows && <SignersSkeleton />}
      {rows?.map((r) => (
        <div className="card" key={r.role}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div className="stack gap-1" style={{ flex: 1, minWidth: 200 }}>
              <div className="sub">{r.title}</div>
              <div style={{ fontSize: "1.2rem", fontWeight: 700 }}>{r.name}</div>
              <div className="sub">{r.uses}</div>
              {r.role === "checker" && r.phone && <div className="sub">WhatsApp: +{r.phone}</div>}
            </div>
            {(() => {
              const missing = !r.hasSignature || (r.paraf && !r.hasParaf);
              return <span className={`badge ${missing ? "warn" : "ok"}`}>{missing ? "Belum lengkap" : "Lengkap"}</span>;
            })()}
          </div>
          {editing === r.role ? (
            <Editor row={r} onCancel={() => setEditing(null)} onSaved={(text) => { setMsg(text); setEditing(null); load(); }} />
          ) : (
            <>
              <div className="signer-grid">
                {(r.paraf ? (["signature", "paraf"] as Kind[]) : (["signature"] as Kind[])).map((k) => {
                  const has = k === "paraf" ? r.hasParaf : r.hasSignature;
                  return (
                    <div key={k} className="stack gap-1">
                      <div className="sub">{KIND_LABEL[k]}</div>
                      <div className="sigbox checker">
                        {has ? <img alt={`${KIND_LABEL[k]} ${r.name}`} src={`/api/admin/signers/${r.role}/${k}?v=${r.version}`} /> : <span className="sub">Belum ada</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="row">
                <button className="btn sm" onClick={() => { setMsg(""); setEditing(r.role); }}>Ubah orang / tanda tangan</button>
                {r.updatedAt && <span className="sub">Terakhir diubah {new Date(r.updatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</span>}
              </div>
            </>
          )}
        </div>
      ))}
      <div className="card">
        <h2>Cek posisi di dokumen</h2>
        <p className="sub">Contoh dokumen dengan tanda tangan yang aktif sekarang, untuk memastikan letaknya pas</p>
        <div className="row">
          {([["st", "Surat Tugas"], ["tum", "TUM"], ["deklarasi", "Deklarasi"]] as const).map(([k, label]) => (
            <button key={k} className={`btn sm ${preview === k ? "" : "sec"}`} onClick={() => setPreview(preview === k ? null : k)}>{label}</button>
          ))}
        </div>
        {preview && (
          <div className="stack gap-2">
            <PdfPreview key={preview} src={`/api/admin/signers/preview?doc=${preview}&v=${rows?.map((r) => r.version + r.name).join("") ?? ""}`} title={`Contoh ${preview}`} />
            <a className="sub" href={`/api/admin/signers/preview?doc=${preview}`} target="_blank" rel="noreferrer">Buka sebagai PDF</a>
          </div>
        )}
      </div>
    </>
  );
}

function Editor({ row, onCancel, onSaved }: { row: Row; onCancel: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState(row.name);
  const [phone, setPhone] = useState(row.phone ?? "");
  const [images, setImages] = useState<Partial<Record<Kind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const kinds: Kind[] = row.paraf ? ["signature", "paraf"] : ["signature"];
  const nameChanged = name.trim().replace(/\s+/g, " ") !== row.name;
  const phoneChanged = row.role === "checker" && phone.trim() !== (row.phone ?? "");

  async function save() {
    setErr("");
    const n = name.trim().replace(/\s+/g, " ");
    if (n.length < 3) return setErr("Nama wajib diisi");
    const keptOld = kinds.filter((k) => !images[k] && (k === "paraf" ? row.hasParaf : row.hasSignature));
    const missing = kinds.filter((k) => !images[k] && !(k === "paraf" ? row.hasParaf : row.hasSignature));
    if (nameChanged && keptOld.length) {
      const ok = await ask({
        title: "Tanda tangan belum diganti",
        message: `Nama diganti menjadi ${n}, tetapi ${keptOld.map((k) => KIND_LABEL[k].toLowerCase()).join(" dan ")} masih milik ${row.name}.\n\nJika orangnya berganti, minta tanda tangan orang baru dulu`,
        ok: "Tetap simpan", cancel: "Kembali", danger: true,
      });
      if (!ok) return;
    }
    if (!nameChanged && !phoneChanged && !images.signature && !images.paraf) return setErr("Belum ada yang diubah");
    setBusy(true);
    const r = await fetch(`/api/admin/signers/${row.role}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(nameChanged ? { name: n } : {}), ...(phoneChanged ? { phone } : {}), ...images }),
    });
    const j = await r.json().catch(() => ({ error: "Gagal menyimpan" }));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Gagal menyimpan");
    onSaved(`${row.title}: ${n} tersimpan${missing.length ? `, ${missing.map((k) => KIND_LABEL[k].toLowerCase()).join(" dan ")} masih kosong` : ""}`);
  }

  return (
    <div className="stack">
      <Field label="Nama lengkap">
        <input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </Field>
      {row.role === "checker" && (
        <Field label={'Nomor WhatsApp admin (untuk tombol "Chat admin" di halaman karyawan)'}>
          <input type="tel" inputMode="tel" value={phone} placeholder="0856 0945 9604" onChange={(e) => setPhone(e.target.value)} />
        </Field>
      )}
      {nameChanged && <p className="sub">Orang baru? Minta tanda tangannya di bawah{row.paraf ? ", juga parafnya" : ""}</p>}
      <div className="signer-grid">
        {kinds.map((k) => (
          <ImageInput key={k} kind={k} who={name.trim() || row.name}
            current={(k === "paraf" ? row.hasParaf : row.hasSignature) ? `/api/admin/signers/${row.role}/${k}?v=${row.version}` : null}
            value={images[k]} onChange={(v) => setImages((m) => ({ ...m, [k]: v }))} />
        ))}
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="row">
        <button className="btn ok" disabled={busy} onClick={save}>{busy ? "Menyimpan…" : "Simpan"}</button>
        <button className="btn sec" disabled={busy} onClick={onCancel}>Batal</button>
      </div>
    </div>
  );
}

/** One image of the package: keep the current one, upload a photo (paper removed), or sign on screen. */
function ImageInput({ kind, who, current, value, onChange }: {
  kind: Kind; who: string; current: string | null; value?: string; onChange: (v: string | undefined) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [strength, setStrength] = useState(0.5);
  const [err, setErr] = useState("");
  const [pad, setPad] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // re-run the background removal whenever the photo or the slider changes
  useEffect(() => {
    if (!file) return;
    let live = true;
    const t = setTimeout(() => {
      signatureFromFile(file, strength).then((u) => { if (live) { setErr(""); onChange(u); } }).catch((x) => { if (live) setErr(x instanceof Error ? x.message : "Gagal memproses foto"); });
    }, 120);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, strength]);

  const shown = value ?? current;
  return (
    <div className="stack gap-2">
      <div className="sub">{KIND_LABEL[kind]}{value ? " (baru, belum disimpan)" : ""}</div>
      <div className="sigbox checker">
        {shown ? <img alt={KIND_LABEL[kind]} src={shown} /> : <span className="sub">Belum ada</span>}
      </div>
      <div className="row">
        <button type="button" className="btn sec sm" onClick={() => fileInput.current?.click()}>Unggah foto</button>
        <button type="button" className="btn sec sm" onClick={() => { setFile(null); setPad(true); }}>Tanda tangan di layar</button>
        {value && <button type="button" className="btn sec sm" onClick={() => { setFile(null); onChange(undefined); }}>Pakai yang lama</button>}
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => {
          const f = e.target.files?.[0]; e.target.value = "";
          if (f) { setStrength(0.5); setFile(f); }
        }} />
      </div>
      {file && (
        <div>
          <label className="sub stack gap-1">
            Kepekatan tinta: geser ke kiri jika masih ada bayangan kertas, ke kanan jika garis tanda tangan terputus
            <input type="range" min={0} max={1} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
          </label>
        </div>
      )}
      {err && <div className="err">{err}</div>}
      {pad && <PadOverlay title={`${KIND_LABEL[kind]} ${who}`} kind={kind} onClose={() => setPad(false)} onDone={(u) => { setPad(false); onChange(u); }} />}
    </div>
  );
}

/** Full-screen drawing area, so the person can sign comfortably on a phone or laptop. */
function PadOverlay({ title, kind, onClose, onDone }: { title: string; kind: Kind; onClose: () => void; onDone: (u: string) => void }) {
  const pad = useRef<SignaturePadHandle>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="signpad-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2>
      <p className="sub">
        {kind === "paraf" ? "Buat paraf singkat" : "Tanda tangan"} dengan jari, stylus, atau mouse. Ukuran tidak masalah, hasilnya dipotong dan disesuaikan otomatis
      </p>
      <SignaturePad ref={pad} className="tall" hint="Tanda tangan di dalam kotak" />
      {err && <div className="err">{err}</div>}
      <div className="row">
        <button className="btn ok" onClick={() => { const u = pad.current?.toDataUrl(); if (u) onDone(u); else setErr("Tanda tangan dulu di dalam kotak"); }}>Pakai</button>
        <button className="btn sec" onClick={onClose}>Batal</button>
      </div>
    </div>
  );
}
