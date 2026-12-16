"use client";
import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Field } from "@/components/Field";
import { SignaturePad, SignaturePadHandle } from "@/components/SignaturePad";
import { blobToBase64, compressToJpeg, digits, rupiah } from "@/lib/clientImage";

interface Prefill {
  nrp: string; nama: string; divisi: string; department: string; statusJob: string; serialNumber: string; beban: string;
  daerahTujuan: string; keperluanDinas: string; tglBerangkat: string; tglKembali: string; uangMuka: number;
}
interface Dest { nama: string; mulai: string; selesai: string }
interface Line { tanggal: string; lokasi: string; keperluan: string; total: string; keterangan: string }
interface Att { fileId: string; name: string; mime: string; line: string }

const emptyLine = (): Line => ({ tanggal: "", lokasi: "", keperluan: "", total: "", keterangan: "" });

export function DeklarasiForm() {
  const router = useRouter();
  const params = useSearchParams();
  const pad = useRef<SignaturePadHandle>(null);
  const [code, setCode] = useState((params.get("st") ?? "").toUpperCase());
  const [loadErr, setLoadErr] = useState("");
  const [st, setSt] = useState<Prefill | null>(null);
  const [head, setHead] = useState({ nrp: "", nama: "", divisi: "", department: "", statusJob: "FIELD", sr: "", keperluan: "" });
  const [dests, setDests] = useState<Dest[]>([{ nama: "", mulai: "", selesai: "" }]);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [atts, setAtts] = useState<Att[]>([]);
  const [uploading, setUploading] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadSt(e?: React.FormEvent) {
    e?.preventDefault();
    setLoadErr("");
    const c = code.trim().toUpperCase();
    const r = await fetch(`/api/st/${encodeURIComponent(c)}`);
    const j = await r.json();
    if (!r.ok) return setLoadErr(j.error ?? "Kode ST tidak ditemukan");
    if (!j.prefill) return setLoadErr("Surat Tugas ini belum disetujui penuh, Deklarasi belum bisa dibuat.");
    const p: Prefill = j.prefill;
    setSt(p);
    setCode(c);
    setHead({ nrp: p.nrp, nama: p.nama, divisi: p.divisi, department: p.department, statusJob: p.statusJob, sr: p.serialNumber, keperluan: p.keperluanDinas });
    setDests([{ nama: p.daerahTujuan, mulai: p.tglBerangkat, selesai: p.tglKembali }]);
  }

  const total = lines.reduce((a, l) => a + digits(l.total), 0);
  const uangMuka = st?.uangMuka ?? 0;
  const kembaliKaryawan = Math.max(total - uangMuka, 0);
  const kembaliKamaju = Math.max(uangMuka - total, 0);

  const setLine = (i: number, k: keyof Line, val: string) => setLines((p) => p.map((l, j) => (j === i ? { ...l, [k]: val } : l)));
  const setDest = (i: number, k: keyof Dest, val: string) => setDests((p) => p.map((l, j) => (j === i ? { ...l, [k]: val } : l)));

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const list = Array.from(files);
    setUploading((n) => n + list.length);
    for (const f of list) {
      try {
        let blob: Blob = f;
        let mime = f.type;
        if (f.type === "application/pdf") {
          if (f.size > 2_900_000) throw new Error(`${f.name}: PDF lebih dari 3 MB`);
        } else if (f.type.startsWith("image/")) {
          blob = await compressToJpeg(f);
          mime = "image/jpeg";
        } else throw new Error(`${f.name}: hanya foto atau PDF`);
        const r = await fetch("/api/files", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stCode: code, name: f.name.slice(0, 100), mime, base64: await blobToBase64(blob) }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(`${f.name}: ${j.error}`);
        setAtts((p) => [...p, { fileId: j.fileId, name: j.name, mime: j.mime, line: "" }]);
      } catch (err) {
        setFatal(err instanceof Error ? err.message : "Gagal mengunggah");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function validate() {
    const e: Record<string, string> = {};
    for (const [k, l] of [["nrp", "NRP"], ["nama", "Nama"], ["divisi", "Divisi"], ["department", "Department"], ["statusJob", "Status job"], ["keperluan", "Keperluan"]] as const)
      if (!head[k].trim()) e[k] = `${l} wajib diisi`;
    dests.forEach((d, i) => {
      if (!d.nama.trim()) e[`d${i}n`] = "Wajib diisi";
      if (!d.mulai) e[`d${i}m`] = "Wajib diisi";
      if (!d.selesai) e[`d${i}s`] = "Wajib diisi";
      else if (d.mulai && d.selesai < d.mulai) e[`d${i}s`] = "Sebelum tanggal mulai";
    });
    lines.forEach((l, i) => {
      if (!l.tanggal) e[`l${i}t`] = "Wajib";
      if (!l.lokasi.trim()) e[`l${i}l`] = "Wajib";
      if (!l.keperluan.trim()) e[`l${i}k`] = "Wajib";
      if (digits(l.total) < 1) e[`l${i}j`] = "Wajib";
    });
    if (atts.length === 0) e.atts = "Unggah minimal satu bukti pembayaran / nota";
    if (pad.current?.isEmpty()) e.signature = "Tanda tangan wajib diisi";
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setFatal("");
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setFatal("Masih ada kolom yang belum lengkap. Periksa yang bertanda merah.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/deklarasi", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stCode: code, ...head, beban: st?.beban ?? "PERUSAHAAN",
          destinations: dests,
          lines: lines.map((l) => ({ ...l, total: digits(l.total) })),
          attachments: atts.map((a) => ({ fileId: a.fileId, name: a.name, mime: a.mime, line: a.line ? Number(a.line) : undefined })),
          signature: pad.current!.toDataUrl(),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Gagal menyimpan");
      router.push(`/deklarasi/${j.code}?new=1`);
    } catch (err) {
      setFatal(err instanceof Error ? err.message : "Gagal menyimpan");
      setBusy(false);
    }
  }

  if (!st) {
    return (
      <>
        <h1>Form Deklarasi</h1>
        <p className="sub">Masukkan kode Surat Tugas (ST) Anda yang sudah disetujui. Data karyawan dan jumlah uang muka diambil dari ST tersebut.</p>
        <form className="card" onSubmit={loadSt}>
          <Field label="Kode ST" req error={loadErr}>
            <input type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ST-261216-AB12C" autoFocus />
          </Field>
          <div style={{ marginTop: 12 }}><button className="btn">Lanjut</button></div>
        </form>
      </>
    );
  }

  const E = (k: string) => errors[k];
  return (
    <form onSubmit={submit} noValidate>
      <h1>Form Deklarasi</h1>
      <p className="sub">Berdasarkan ST <b>{code}</b> · Jumlah uang muka <b>{rupiah(uangMuka)}</b></p>

      <div className="card">
        <h2>Data karyawan</h2>
        <div className="grid">
          <Field label="NRP" req error={E("nrp")}><input type="text" value={head.nrp} onChange={(e) => setHead({ ...head, nrp: e.target.value })} /></Field>
          <Field label="Nama" req error={E("nama")}><input type="text" value={head.nama} onChange={(e) => setHead({ ...head, nama: e.target.value })} /></Field>
          <Field label="Divisi" req error={E("divisi")}><input type="text" value={head.divisi} onChange={(e) => setHead({ ...head, divisi: e.target.value })} /></Field>
          <Field label="Department" req error={E("department")}><input type="text" value={head.department} onChange={(e) => setHead({ ...head, department: e.target.value })} /></Field>
          <Field label="Status job" req error={E("statusJob")}><input type="text" value={head.statusJob} onChange={(e) => setHead({ ...head, statusJob: e.target.value })} /></Field>
          <Field label="S/R"><input type="text" value={head.sr} onChange={(e) => setHead({ ...head, sr: e.target.value })} /></Field>
        </div>
        <div style={{ marginTop: 12 }}>
          <Field label="Keperluan" req error={E("keperluan")}><input type="text" value={head.keperluan} onChange={(e) => setHead({ ...head, keperluan: e.target.value })} /></Field>
        </div>
      </div>

      <div className="card">
        <h2>Cabang / site / kota tujuan</h2>
        {dests.map((d, i) => (
          <div className="line" key={i}>
            <div className="grid three">
              <Field label={`Tujuan ${i + 1}`} req error={E(`d${i}n`)}><input type="text" value={d.nama} onChange={(e) => setDest(i, "nama", e.target.value)} /></Field>
              <Field label="Tanggal mulai" req error={E(`d${i}m`)}><input type="date" value={d.mulai} onChange={(e) => setDest(i, "mulai", e.target.value)} /></Field>
              <Field label="Tanggal selesai" req error={E(`d${i}s`)}><input type="date" min={d.mulai || undefined} value={d.selesai} onChange={(e) => setDest(i, "selesai", e.target.value)} /></Field>
            </div>
            {dests.length > 1 && <button type="button" className="btn sec sm" style={{ marginTop: 8 }} onClick={() => setDests(dests.filter((_, j) => j !== i))}>Hapus tujuan</button>}
          </div>
        ))}
        {dests.length < 4 && <button type="button" className="btn sec sm" onClick={() => setDests([...dests, { nama: "", mulai: "", selesai: "" }])}>+ Tambah tujuan (maks. 4)</button>}
      </div>

      <div className="card">
        <h2>Rincian pengeluaran</h2>
        <p className="sub">Tambahkan baris sebanyak yang dibutuhkan; formulir cetak akan menambah baris otomatis bila lebih dari 9.</p>
        {lines.map((l, i) => (
          <div className="line" key={i}>
            <b>Baris {i + 1}</b>
            <div className="grid" style={{ marginTop: 8 }}>
              <Field label="Tanggal" req error={E(`l${i}t`)}><input type="date" value={l.tanggal} onChange={(e) => setLine(i, "tanggal", e.target.value)} /></Field>
              <Field label="Lokasi" req error={E(`l${i}l`)}><input type="text" value={l.lokasi} onChange={(e) => setLine(i, "lokasi", e.target.value)} /></Field>
              <Field label="Keperluan biaya" req error={E(`l${i}k`)}><input type="text" value={l.keperluan} onChange={(e) => setLine(i, "keperluan", e.target.value)} placeholder="UPD, BBM, Hotel…" /></Field>
              <Field label="Total biaya (Rp)" req error={E(`l${i}j`)}>
                <input type="text" inputMode="numeric" value={l.total ? digits(l.total).toLocaleString("id-ID") : ""} onChange={(e) => setLine(i, "total", e.target.value)} />
              </Field>
            </div>
            <div style={{ marginTop: 8 }}>
              <Field label="Keterangan (jelaskan tiap pengeluaran)"><input type="text" value={l.keterangan} maxLength={300} onChange={(e) => setLine(i, "keterangan", e.target.value)} placeholder="Contoh: UPD 19 hari (12 Okt - 30 Okt 2026)" /></Field>
            </div>
            {lines.length > 1 && <button type="button" className="btn sec sm" style={{ marginTop: 8 }} onClick={() => { setLines(lines.filter((_, j) => j !== i)); setAtts((p) => p.map((a) => (a.line === String(i + 1) ? { ...a, line: "" } : a))); }}>Hapus baris</button>}
          </div>
        ))}
        {lines.length < 40 && <button type="button" className="btn sec" onClick={() => setLines([...lines, emptyLine()])}>+ Tambah baris</button>}
        <div className="total"><span>TOTAL PENGELUARAN</span><span>{rupiah(total)}</span></div>
        <table className="t" style={{ marginTop: 8 }}>
          <tbody>
            <tr><td>Jumlah uang muka (dari ST)</td><td style={{ textAlign: "right" }}>{rupiah(uangMuka)}</td></tr>
            <tr><td>Jumlah pengeluaran</td><td style={{ textAlign: "right" }}>{rupiah(total)}</td></tr>
            <tr><td>Kembali ke karyawan</td><td style={{ textAlign: "right" }}>{kembaliKaryawan ? rupiah(kembaliKaryawan) : "—"}</td></tr>
            <tr><td>Kembali ke PT. Kamaju</td><td style={{ textAlign: "right" }}>{kembaliKamaju ? rupiah(kembaliKamaju) : "—"}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Lampiran: bukti pembayaran &amp; nota</h2>
        <p className="sub">Foto (otomatis dikecilkan) atau PDF maks. 3 MB. Lampiran dicetak di bawah form Deklarasi.</p>
        <input type="file" accept="image/*,application/pdf" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        {uploading > 0 && <p className="sub">Mengunggah {uploading} file…</p>}
        {E("atts") && <div className="err">{E("atts")}</div>}
        {atts.map((a, i) => (
          <div className="row" key={a.fileId} style={{ marginTop: 8 }}>
            <span style={{ flex: 1, minWidth: 140 }}>{a.name}</span>
            <select style={{ width: 190 }} value={a.line} onChange={(e) => setAtts((p) => p.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)))}>
              <option value="">Untuk baris… (opsional)</option>
              {lines.map((_, j) => <option key={j} value={j + 1}>Baris {j + 1}</option>)}
            </select>
            <button type="button" className="btn sec sm" onClick={() => setAtts(atts.filter((_, j) => j !== i))}>Hapus</button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Tanda tangan pelaksana tugas</h2>
        <SignaturePad ref={pad} />
        {E("signature") && <div className="err">{E("signature")}</div>}
      </div>

      {fatal && <div className="notice" style={{ borderColor: "var(--bad)", marginBottom: 12 }}>{fatal}</div>}
      <button className="btn" disabled={busy || uploading > 0}>{busy ? "Mengirim…" : "Kirim Deklarasi"}</button>
    </form>
  );
}
