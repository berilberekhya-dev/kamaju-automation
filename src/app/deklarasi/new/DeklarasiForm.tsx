"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Field } from "@/components/Field";
import { KEPERLUAN_BIAYA } from "@/lib/types";
import { SignaturePad, SignaturePadHandle } from "@/components/SignaturePad";
import { ask } from "@/lib/ask";
import { useLeaveWarning } from "@/lib/useLeaveWarning";
import { enqueue } from "@/lib/outbox";
import { cachedView, fetchView } from "@/lib/viewCache";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { FormSkeleton } from "@/components/Skeleton";
import { celebrate } from "@/lib/celebrate";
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
  const [looking, setLooking] = useState(false);
  const [upErrs, setUpErrs] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  useLeaveWarning(touched && !busy);

  // opened from an ST status page (?st=ST-...): pull the data straight away
  useEffect(() => {
    if (code) void loadSt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applySt(c: string, p: Prefill) {
    setSt(p);
    setCode(c);
    setHead({ nrp: p.nrp, nama: p.nama, divisi: p.divisi, department: p.department, statusJob: p.statusJob, sr: p.serialNumber, keperluan: p.keperluanDinas });
    setDests([{ nama: p.daerahTujuan, mulai: p.tglBerangkat, selesai: p.tglKembali }]);
  }
  async function loadSt(e?: React.FormEvent) {
    e?.preventDefault();
    setLoadErr("");
    const c = code.trim().toUpperCase();
    // the status page already fetched this ST: open the form from that at once, then double-check in the background
    const seen = cachedView(c);
    if (seen?.prefill) {
      applySt(c, seen.prefill);
      fetchView("st", c).then(({ ok, json }) => {
        if (!ok || !json.prefill) { setSt(null); setLoadErr(json.error ?? "Surat Tugas ini belum disetujui penuh, Deklarasi belum bisa dibuat"); }
      }).catch(() => {});
      return;
    }
    setLooking(true);
    try {
      const { ok, json: j } = await fetchView("st", c);
      if (!ok) return setLoadErr(j.error ?? "Kode ST tidak ditemukan");
      if (!j.prefill) return setLoadErr("Surat Tugas ini belum disetujui penuh, Deklarasi belum bisa dibuat");
      applySt(c, j.prefill);
    } catch {
      setLoadErr("Gagal memuat data ST");
    } finally {
      setLooking(false);
    }
  }

  const total = lines.reduce((a, l) => a + digits(l.total), 0);
  const uangMuka = st?.uangMuka ?? 0;
  const kembaliKaryawan = Math.max(total - uangMuka, 0);
  const kembaliKamaju = Math.max(uangMuka - total, 0);

  const selisih = kembaliKaryawan ? `Pengeluaran melebihi uang muka. Kembali ke karyawan: ${rupiah(kembaliKaryawan)}`
    : kembaliKamaju ? `Pengeluaran kurang dari uang muka. Kembali ke PT. Kamaju: ${rupiah(kembaliKamaju)}` : "Pengeluaran sama dengan uang muka";

  const setLine = (i: number, k: keyof Line, val: string) => setLines((p) => p.map((l, j) => (j === i ? { ...l, [k]: val } : l)));
  const setDest = (i: number, k: keyof Dest, val: string) => setDests((p) => p.map((l, j) => (j === i ? { ...l, [k]: val } : l)));

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const list = Array.from(files);
    setUpErrs([]);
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
        const msg = err instanceof Error ? err.message : "Gagal mengunggah";
        setUpErrs((p) => [...p, msg]);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  async function removeDest(i: number) {
    const d = dests[i];
    if ((d.nama || d.mulai || d.selesai) && !(await ask({ title: `Hapus tujuan ${i + 1}?`, message: d.nama || "Tanggal yang sudah diisi akan hilang.", ok: "Hapus", danger: true }))) return;
    setDests((p) => p.filter((_, j) => j !== i));
  }
  async function removeLine(i: number) {
    const l = lines[i];
    if (Object.values(l).some(Boolean) && !(await ask({ title: `Hapus baris ${i + 1}?`, message: [l.keperluan, l.total && rupiah(digits(l.total))].filter(Boolean).join(", ") || "Isi baris ini akan hilang.", ok: "Hapus", danger: true }))) return;
    setLines((p) => p.filter((_, j) => j !== i));
    // receipts of the removed line lose their link; those of later lines follow their line up
    setAtts((p) => p.map((a) => { const n = Number(a.line); return n === i + 1 ? { ...a, line: "" } : n > i + 1 ? { ...a, line: String(n - 1) } : a; }));
  }
  async function removeAtt(a: Att) {
    if (await ask({ title: "Hapus lampiran?", message: a.name, ok: "Hapus", danger: true })) setAtts((p) => p.filter((x) => x.fileId !== a.fileId));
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
      if (!l.keperluan) e[`l${i}k`] = "Wajib";
      if (!l.keterangan.trim()) e[`l${i}d`] = "Wajib";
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
      setFatal("Masih ada kolom yang belum lengkap. Periksa yang bertanda merah");
      // after React has painted the messages
      requestAnimationFrame(() => document.querySelector(".err")?.scrollIntoView({ block: "center" }));
      return;
    }
    if (!(await ask({
      title: "Kirim Deklarasi?",
      message: `Nama: ${head.nama}\nNRP: ${head.nrp}\nTotal pengeluaran: ${rupiah(total)}\n${selisih}\nLampiran: ${atts.length} file\n\nSetelah dikirim, data tidak bisa diubah.`,
      ok: "Kirim", cancel: "Periksa lagi",
    }))) return;
    setBusy(true);
    // optimistic: save in the background, go to the status page at once
    const code2 = enqueue("deklarasi", {
      stCode: code, ...head, beban: st?.beban ?? "PERUSAHAAN",
      destinations: dests,
      lines: lines.map((l) => ({ ...l, total: digits(l.total) })),
      attachments: atts.map((a) => ({ fileId: a.fileId, name: a.name, mime: a.mime, line: a.line ? Number(a.line) : undefined })),
      signature: pad.current!.toDataUrl(),
    }, { nama: head.nama, nrp: head.nrp });
    celebrate();
    router.replace(`/deklarasi/${code2}?new=1`);
  }

  if (!st) {
    return (
      <div className="sheet">
        <h1>Form Deklarasi</h1>
        <p className="sub">Masukkan kode Surat Tugas (ST) Anda yang sudah disetujui. Data karyawan dan jumlah uang muka diambil dari ST tersebut</p>
        <form className="card" onSubmit={loadSt}>
          <h2>Kode Surat Tugas</h2>
          <Field label="Kode ST" req error={loadErr}>
            <input type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ST-261216-AB12C" autoFocus />
          </Field>
          <div><button className="btn" disabled={looking} aria-busy={looking}>Lanjut</button></div>
        </form>
        {looking && <FormSkeleton />}
        <div className="notice">
          <b>Lupa kode ST?</b> Hubungi admin, sebutkan nama dan NRP Anda.
          <div style={{ marginTop: 8 }}><WhatsAppButton message="Halo {admin}, saya ingin mengisi Deklarasi tetapi lupa kode ST saya. Mohon dibantu. Nama saya: , NRP: " /></div>
        </div>
      </div>
    );
  }

  const E = (k: string) => errors[k];
  return (
    <form className="sheet" onSubmit={submit} onChange={() => setTouched(true)} noValidate>
      <h1>Form Deklarasi</h1>
      <p className="sub">Berdasarkan ST <b>{code}</b> · Jumlah uang muka <b>{rupiah(uangMuka)}</b></p>

      <div className="card">
        <h2>Data karyawan</h2>
        <div className="grid">
          <Field label="Nama" req wide error={E("nama")}><input type="text" value={head.nama} onChange={(e) => setHead({ ...head, nama: e.target.value })} /></Field>
          <Field label="NRP" req error={E("nrp")}><input type="text" value={head.nrp} onChange={(e) => setHead({ ...head, nrp: e.target.value })} /></Field>
          <Field label="Divisi" req error={E("divisi")}><input type="text" value={head.divisi} onChange={(e) => setHead({ ...head, divisi: e.target.value })} /></Field>
          <Field label="Department" req error={E("department")}><input type="text" value={head.department} onChange={(e) => setHead({ ...head, department: e.target.value })} /></Field>
          <Field label="Status job" req error={E("statusJob")}><input type="text" value={head.statusJob} onChange={(e) => setHead({ ...head, statusJob: e.target.value })} /></Field>
          <Field label="S/R"><input type="text" value={head.sr} onChange={(e) => setHead({ ...head, sr: e.target.value })} /></Field>
        </div>
        <div>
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
            {dests.length > 1 && <button type="button" className="btn sec sm" onClick={() => removeDest(i)}>Hapus tujuan</button>}
          </div>
        ))}
        {dests.length < 4 && <button type="button" className="btn sec sm" onClick={() => setDests([...dests, { nama: "", mulai: "", selesai: "" }])}>+ Tambah tujuan (maks. 4)</button>}
      </div>

      <div className="card">
        <h2>Rincian pengeluaran</h2>
        <p className="sub">Tambah baris sesuai kebutuhan</p>
        {lines.map((l, i) => (
          <div className="line" key={i}>
            <b>Baris {i + 1}</b>
            <div className="grid">
              <Field label="Tanggal" req error={E(`l${i}t`)}><input type="date" value={l.tanggal} onChange={(e) => setLine(i, "tanggal", e.target.value)} /></Field>
              <Field label="Lokasi" req error={E(`l${i}l`)}><input type="text" value={l.lokasi} onChange={(e) => setLine(i, "lokasi", e.target.value)} /></Field>
              <Field label="Keperluan biaya" req error={E(`l${i}k`)}>
                <select value={l.keperluan} onChange={(e) => setLine(i, "keperluan", e.target.value)}>
                  <option value="" disabled>Pilih…</option>
                  {KEPERLUAN_BIAYA.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </Field>
              <Field label="Total biaya (Rp)" req error={E(`l${i}j`)}>
                <input type="text" inputMode="numeric" value={l.total ? digits(l.total).toLocaleString("id-ID") : ""} onChange={(e) => setLine(i, "total", e.target.value)} />
              </Field>
            </div>
            <div>
              <Field label="Keterangan (jelaskan tiap pengeluaran)" req error={E(`l${i}d`)}><input type="text" value={l.keterangan} maxLength={300} onChange={(e) => setLine(i, "keterangan", e.target.value)} placeholder="Contoh: UPD 19 hari (12 Okt - 30 Okt 2026)" /></Field>
            </div>
            {lines.length > 1 && <button type="button" className="btn sec sm" onClick={() => removeLine(i)}>Hapus baris</button>}
          </div>
        ))}
        {lines.length < 40 && <button type="button" className="btn sec" onClick={() => setLines([...lines, emptyLine()])}>+ Tambah baris</button>}
        <div className="total"><span>Total pengeluaran</span><span>{rupiah(total)}</span></div>
        <table className="t">
          <tbody>
            <tr><td>Jumlah uang muka (dari ST)</td><td style={{ textAlign: "right" }}>{rupiah(uangMuka)}</td></tr>
            <tr><td>Jumlah pengeluaran</td><td style={{ textAlign: "right" }}>{rupiah(total)}</td></tr>
            <tr><td>Kembali ke karyawan</td><td style={{ textAlign: "right" }}>{kembaliKaryawan ? rupiah(kembaliKaryawan) : "—"}</td></tr>
            <tr><td>Kembali ke PT. Kamaju</td><td style={{ textAlign: "right" }}>{kembaliKamaju ? rupiah(kembaliKamaju) : "—"}</td></tr>
          </tbody>
        </table>
        {total > 0 && total !== uangMuka && <div className="notice warn" role="status">{selisih}</div>}
      </div>

      <div className="card">
        <h2>Lampiran: bukti pembayaran &amp; nota</h2>
        <p className="sub">Foto (otomatis dikecilkan) atau PDF maks. 3 MB. Lampiran dicetak di bawah form Deklarasi</p>
        <input type="file" accept="image/*,application/pdf" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        {upErrs.length > 0 && (
          <div className="notice bad row" role="alert">
            <div style={{ flex: 1 }}><b>File ini tidak terunggah:</b>{upErrs.map((m, i) => <div key={i}>{m}</div>)}</div>
            <button type="button" className="btn sec sm" onClick={() => setUpErrs([])}>Tutup</button>
          </div>
        )}
        {uploading > 0 && <p className="sub">Mengunggah {uploading} file…</p>}
        {E("atts") && <div className="err">{E("atts")}</div>}
        {atts.map((a, i) => (
          <div className="row" key={a.fileId}>
            <span style={{ flex: 1, minWidth: 140 }}>{a.name}</span>
            <select style={{ width: 190 }} value={a.line} onChange={(e) => setAtts((p) => p.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)))}>
              <option value="">Untuk baris… (opsional)</option>
              {lines.map((_, j) => <option key={j} value={j + 1}>Baris {j + 1}</option>)}
            </select>
            <button type="button" className="btn sec sm" onClick={() => removeAtt(a)}>Hapus</button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Tanda tangan pelaksana tugas</h2>
        <SignaturePad ref={pad} onChange={() => setTouched(true)} />
        {E("signature") && <div className="err">{E("signature")}</div>}
      </div>

      {fatal && <div className="notice bad" role="alert">{fatal}</div>}
      <button className="btn" disabled={busy || uploading > 0}>{busy ? "Mengirim…" : "Kirim Deklarasi"}</button>
    </form>
  );
}
