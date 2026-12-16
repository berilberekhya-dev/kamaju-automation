"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Field } from "@/components/Field";
import { SignaturePad, SignaturePadHandle } from "@/components/SignaturePad";
import { ESTIMASI_ITEMS, EstimasiKey } from "@/lib/types";
import { jumlahHari } from "@/lib/format";
import { digits, rupiah } from "@/lib/clientImage";

type Errors = Record<string, string>;

export function StForm() {
  const router = useRouter();
  const pad = useRef<SignaturePadHandle>(null);
  const [v, setV] = useState({
    nrp: "", nama: "", golongan: "", jabatan: "", divisi: "", department: "",
    perusahaanTujuan: "", keperluanDinas: "", serialNumber: "", daerahTujuan: "",
    tglBerangkat: "", tglKembali: "", statusJobKeterangan: "",
  });
  const [ticked, setTicked] = useState<Partial<Record<EstimasiKey, boolean>>>({});
  const [amount, setAmount] = useState<Partial<Record<EstimasiKey, string>>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [fatal, setFatal] = useState("");

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  const hari = v.tglBerangkat && v.tglKembali && v.tglKembali >= v.tglBerangkat ? `${jumlahHari(v.tglBerangkat, v.tglKembali)} Hari` : "";
  const total = ESTIMASI_ITEMS.reduce((a, it) => a + (ticked[it.key] ? digits(amount[it.key] ?? "") : 0), 0);

  function validate(): Errors {
    const e: Errors = {};
    const need: [keyof typeof v, string][] = [
      ["nrp", "NRP"], ["nama", "Nama"], ["jabatan", "Jabatan"], ["divisi", "Divisi"], ["department", "Department"],
      ["perusahaanTujuan", "Perusahaan tujuan"], ["keperluanDinas", "Keperluan dinas"], ["daerahTujuan", "Daerah / negara tujuan"],
      ["tglBerangkat", "Tanggal berangkat"], ["tglKembali", "Tanggal kembali"],
    ];
    for (const [k, l] of need) if (!v[k].trim()) e[k] = `${l} wajib diisi`;
    if (v.tglBerangkat && v.tglKembali && v.tglKembali < v.tglBerangkat) e.tglKembali = "Tanggal kembali tidak boleh sebelum tanggal berangkat";
    const anyTick = ESTIMASI_ITEMS.some((i) => ticked[i.key]);
    if (!anyTick) e.estimasi = "Centang minimal satu rincian estimasi";
    for (const i of ESTIMASI_ITEMS) if (ticked[i.key] && digits(amount[i.key] ?? "") < 1) e[`amt_${i.key}`] = "Isi nominal";
    if (pad.current?.isEmpty()) e.signature = "Tanda tangan wajib diisi";
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setFatal("");
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      document.querySelector("[data-first-error]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true);
    try {
      const estimasi: Record<string, number> = {};
      for (const i of ESTIMASI_ITEMS) if (ticked[i.key]) estimasi[i.key] = digits(amount[i.key] ?? "");
      const res = await fetch("/api/st", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...v, estimasi, signature: pad.current!.toDataUrl() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal menyimpan");
      router.push(`/st/${data.code}?new=1`);
    } catch (err) {
      setFatal(err instanceof Error ? err.message : "Gagal menyimpan");
      setBusy(false);
    }
  }

  const E = (k: string) => errors[k];
  const firstErr = Object.keys(errors)[0];
  const inp = (k: keyof typeof v, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input type="text" value={v[k]} onChange={set(k)} {...extra} {...(firstErr === k ? { "data-first-error": true } : {})} />
  );

  return (
    <form onSubmit={submit} noValidate>
      <h1>Form Permintaan Surat Tugas</h1>
      <p className="sub">Kolom bertanda <span style={{ color: "var(--bad)" }}>*</span> wajib diisi.</p>

      <div className="card">
        <h2>Data karyawan</h2>
        <div className="grid">
          <Field label="NRP" req error={E("nrp")}>{inp("nrp", { inputMode: "numeric" })}</Field>
          <Field label="Nama" req error={E("nama")}>{inp("nama", { autoComplete: "name" })}</Field>
          <Field label="Golongan">{inp("golongan")}</Field>
          <Field label="Jabatan" req error={E("jabatan")}>{inp("jabatan")}</Field>
          <Field label="Divisi" req error={E("divisi")}>{inp("divisi")}</Field>
          <Field label="Department" req error={E("department")}>{inp("department")}</Field>
        </div>
      </div>

      <div className="card">
        <h2>Tujuan dinas</h2>
        <div className="grid">
          <Field label="Perusahaan tujuan" req error={E("perusahaanTujuan")}>{inp("perusahaanTujuan")}</Field>
          <Field label="Keperluan dinas" req error={E("keperluanDinas")}>{inp("keperluanDinas")}</Field>
          <Field label="Beban"><input type="text" value="PERUSAHAAN" readOnly /></Field>
          <Field label="Serial number / SR">{inp("serialNumber")}</Field>
          <Field label="Daerah / negara tujuan" req error={E("daerahTujuan")}>{inp("daerahTujuan")}</Field>
          <span />
          <Field label="Tanggal berangkat" req error={E("tglBerangkat")}>
            <input type="date" value={v.tglBerangkat} onChange={set("tglBerangkat")} {...(firstErr === "tglBerangkat" ? { "data-first-error": true } : {})} />
          </Field>
          <Field label="Tanggal kembali" req error={E("tglKembali")}>
            <input type="date" value={v.tglKembali} min={v.tglBerangkat || undefined} onChange={set("tglKembali")} {...(firstErr === "tglKembali" ? { "data-first-error": true } : {})} />
          </Field>
          <Field label="Jumlah hari"><input type="text" value={hari} readOnly placeholder="Otomatis" /></Field>
          <Field label="Status job pekerjaan"><input type="text" value="FIELD" readOnly /></Field>
        </div>
        <div style={{ marginTop: 12 }}>
          <Field label="Penjelasan tujuan (opsional, tampil di kotak di samping Status Job)">
            <textarea rows={2} value={v.statusJobKeterangan} onChange={set("statusJobKeterangan")} maxLength={200} />
          </Field>
        </div>
      </div>

      <div className="card" {...(firstErr === "estimasi" ? { "data-first-error": true } : {})}>
        <h2>Rincian estimasi perjalanan dinas</h2>
        <p className="sub">Centang yang dibutuhkan (minimal satu), lalu isi nominalnya.</p>
        {E("estimasi") && <div className="err" style={{ marginBottom: 6 }}>{E("estimasi")}</div>}
        {ESTIMASI_ITEMS.map((it) => (
          <div className="chk" key={it.key}>
            <input
              type="checkbox" id={`c_${it.key}`} checked={!!ticked[it.key]}
              onChange={(e) => setTicked((p) => ({ ...p, [it.key]: e.target.checked }))}
            />
            <label htmlFor={`c_${it.key}`}>{it.label}</label>
            <div className="amt">
              {ticked[it.key] && (
                <>
                  <input
                    type="text" inputMode="numeric" placeholder="Nominal (Rp)" aria-label={`Nominal ${it.label}`}
                    value={amount[it.key] ? digits(amount[it.key]!).toLocaleString("id-ID") : ""}
                    onChange={(e) => setAmount((p) => ({ ...p, [it.key]: e.target.value }))}
                  />
                  {E(`amt_${it.key}`) && <div className="err">{E(`amt_${it.key}`)}</div>}
                </>
              )}
            </div>
          </div>
        ))}
        <div className="total"><span>TOTAL ESTIMASI</span><span>{rupiah(total)}</span></div>
      </div>

      <div className="card" {...(firstErr === "signature" ? { "data-first-error": true } : {})}>
        <h2>Tanda tangan pelaksana tugas</h2>
        <p className="sub">Nama di bawah tanda tangan akan terisi otomatis: <b>{v.nama ? `(${v.nama.toUpperCase()})` : "(nama Anda)"}</b></p>
        <SignaturePad ref={pad} />
        {E("signature") && <div className="err">{E("signature")}</div>}
      </div>

      {fatal && <div className="notice" style={{ borderColor: "var(--bad)", marginBottom: 12 }}>{fatal}</div>}
      <button className="btn" disabled={busy}>{busy ? "Mengirim…" : "Kirim Surat Tugas"}</button>
    </form>
  );
}
