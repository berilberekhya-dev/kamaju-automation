"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SIGNATURE_SLOTS, SignatureKey } from "@/lib/types";
import { signatureFromFile } from "@/lib/clientImage";
import { SignaturePad, SignaturePadHandle } from "@/components/SignaturePad";

export function Signatures() {
  const [have, setHave] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState("");
  const [drawFor, setDrawFor] = useState<SignatureKey | null>(null);
  const [bust, setBust] = useState(0);
  const pad = useRef<SignaturePadHandle>(null);
  const load = () => fetch("/api/admin/signatures").then((r) => r.json()).then(setHave);
  useEffect(() => { load(); }, []);

  async function save(key: SignatureKey, image: string) {
    setMsg("");
    const r = await fetch(`/api/admin/signatures/${key}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image }) });
    const j = await r.json();
    if (!r.ok) return setMsg(j.error);
    setMsg("Tersimpan."); setDrawFor(null); setBust((n) => n + 1); load();
  }
  return (
    <>
      <p><Link href="/admin">← Dokumen</Link></p>
      <h1>Tanda tangan &amp; paraf</h1>
      <p className="sub">Unggah foto tanda tangan di atas kertas putih (latar putih otomatis dibuang) atau gambar langsung. File disimpan privat dan hanya dipakai saat Anda menekan tombol persetujuan.</p>
      {msg && <div className="notice" style={{ marginBottom: 10 }}>{msg}</div>}
      {SIGNATURE_SLOTS.map((s) => (
        <div className="card" key={s.key}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div><b>{s.label}</b><div className="sub" style={{ margin: 0 }}>{s.hint}</div></div>
            <span className={`badge ${have[s.key] ? "ok" : "warn"}`}>{have[s.key] ? "Sudah ada" : "Belum ada"}</span>
          </div>
          {have[s.key] && <img alt={s.label} src={`/api/admin/signatures/${s.key}?v=${bust}`} style={{ maxHeight: 90, marginTop: 8, background: "repeating-conic-gradient(#eee 0 25%, #fff 0 50%) 0 0/14px 14px", border: "1px solid var(--line)" }} />}
          <div className="row" style={{ marginTop: 10 }}>
            <label className="btn sec sm">
              Unggah foto
              <input type="file" accept="image/*" hidden onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                try { await save(s.key, await signatureFromFile(f)); } catch (x) { setMsg(x instanceof Error ? x.message : "Gagal"); }
              }} />
            </label>
            <button className="btn sec sm" onClick={() => setDrawFor(drawFor === s.key ? null : s.key)}>Gambar langsung</button>
          </div>
          {drawFor === s.key && (
            <div style={{ marginTop: 10 }}>
              <SignaturePad ref={pad} />
              <button className="btn sm" style={{ marginTop: 8 }} onClick={() => { const u = pad.current?.toDataUrl(); if (u) save(s.key, u); else setMsg("Gambar dulu tanda tangannya"); }}>Simpan</button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
