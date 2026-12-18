"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Field } from "@/components/Field";
import { SignaturePad, SignaturePadHandle } from "@/components/SignaturePad";
import { ESTIMASI_ITEMS, EstimasiKey, ST_LIMIT, TUM_LIMIT } from "@/lib/types";
import { fmtShort, jumlahHari } from "@/lib/format";
import { digits, rupiah } from "@/lib/clientImage";
import { ask } from "@/lib/ask";
import { useLeaveWarning } from "@/lib/useLeaveWarning";
import { enqueue } from "@/lib/outbox";
import { cachedView, fetchView } from "@/lib/viewCache";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { FormSkeleton } from "@/components/Skeleton";
import { celebrate } from "@/lib/celebrate";

type Errors = Record<string, string>;

const EMPTY = {
  nrp: "", nama: "", golongan: "", jabatan: "", divisi: "", department: "",
  perusahaanTujuan: "", keperluanDinas: "", serialNumber: "", daerahTujuan: "",
  tglBerangkat: "", tglKembali: "", statusJobKeterangan: "",
};

/** The ST form. With mode "tum" it is the TUM (Tambahan Uang Muka) form: the same fields,
 *  pulled from an approved ST by its code; the amounts are the extra money asked for. */
export function StForm({ mode = "st" }: { mode?: "st" | "tum" }) {
  const isTum = mode === "tum";
  const router = useRouter();
  const params = useSearchParams();
  const pad = useRef<SignaturePadHandle>(null);
  const [v, setV] = useState(EMPTY);
  const [stCode, setStCode] = useState((params.get("st") ?? "").toUpperCase());
  const [loaded, setLoaded] = useState<{ code: string; limit: number } | null>(null);
  const [blocked, setBlocked] = useState<{ text: string; tum?: string } | null>(null);
  const [lookupErr, setLookupErr] = useState("");
  const [looking, setLooking] = useState(false);
  const [ticked, setTicked] = useState<Partial<Record<EstimasiKey, boolean>>>({});
  const [amount, setAmount] = useState<Partial<Record<EstimasiKey, string>>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useLeaveWarning(touched && !busy);
  const [fatal, setFatal] = useState("");

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  const hari = v.tglBerangkat && v.tglKembali && v.tglKembali >= v.tglBerangkat ? `${jumlahHari(v.tglBerangkat, v.tglKembali)} Hari` : "";
  const dateWarning = !v.tglBerangkat || !v.tglKembali ? ""
    : v.tglKembali < v.tglBerangkat ? "Tanggal kembali lebih awal dari tanggal berangkat"
    : jumlahHari(v.tglBerangkat, v.tglKembali) > 60 ? `Perjalanan ini ${hari}, lebih dari 60 hari. Pastikan tanggalnya benar` : "";
  const total = ESTIMASI_ITEMS.reduce((a, it) => a + (ticked[it.key] ? digits(amount[it.key] ?? "") : 0), 0);
  // ST: at most Rp 5.000.000. TUM (one per ST): at most Rp 3.000.000.
  const limit = isTum ? loaded?.limit ?? TUM_LIMIT : ST_LIMIT;
  const over = total > limit;
  const what = isTum ? "Tambahan Uang Muka" : "estimasi";

  /** What a looked-up ST means for a TUM: an error text, a block notice, or the data to fill in. */
  function judge(c: string, ok: boolean, j: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!ok) return { err: j.error ?? "Kode ST tidak ditemukan" };
    if (!j.tum) return { err: "Surat Tugas ini belum disetujui penuh, TUM belum bisa dibuat" };
    if (j.tum.existing) return { block: { text: `TUM untuk ${c} sudah pernah dikirim. TUM hanya bisa diajukan satu kali per Surat Tugas`, tum: j.tum.existing } };
    if (j.tum.deklarasiSent) return { block: { text: `Deklarasi untuk ${c} sudah dikirim, TUM tidak bisa dibuat lagi` } };
    return { fill: j.tum };
  }
  function fill(c: string, t: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    setV({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, t.fields[k] ?? ""])) });
    setStCode(c);
    setLoaded({ code: c, limit: t.limit });
    setErrors({});
  }
  async function lookup(e?: React.FormEvent) {
    e?.preventDefault();
    const c = stCode.trim().toUpperCase();
    if (!c) return setLookupErr("Masukkan kode ST");
    setLookupErr("");
    setBlocked(null);
    // the status page already fetched this ST: open the form from that at once, then double-check in the background
    const seen = cachedView(c);
    if (seen?.tum) {
      const first = judge(c, true, seen);
      if (first.fill) {
        fill(c, first.fill);
        fetchView("st", c).then(({ ok, json }) => {
          const now = judge(c, ok, json);
          if (!now.fill) { setLoaded(null); setBlocked(now.block ?? null); setLookupErr(now.err ?? ""); }
        }).catch(() => {});
        return;
      }
    }
    setLooking(true);
    try {
      const { ok, json } = await fetchView("st", c);
      const r = judge(c, ok, json);
      if (r.err) return setLookupErr(r.err);
      if (r.block) return setBlocked(r.block);
      fill(c, r.fill);
    } catch {
      setLookupErr("Gagal memuat data ST");
    } finally {
      setLooking(false);
    }
  }
  // opened from an ST status page (?st=ST-...): pull the data straight away
  useEffect(() => {
    if (isTum && stCode) lookup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    if (anyTick && over) e.over = limitMsg(); // shown live under the total
    if (pad.current?.isEmpty()) e.signature = "Tanda tangan wajib diisi";
    return e;
  }

  function limitMsg() {
    return `Total ${isTum ? "tambahan uang muka" : "estimasi"} maksimal ${rupiah(limit)}. Kurangi nominalnya`;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setFatal("");
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      // after React has painted the messages
      requestAnimationFrame(() => document.querySelector(".err")?.scrollIntoView({ block: "center" }));
      return;
    }
    if (!(await ask({
      title: isTum ? "Kirim Tambahan Uang Muka?" : "Kirim Surat Tugas?",
      message: `${isTum ? `Untuk ST: ${loaded?.code}\n` : ""}Nama: ${v.nama}\nNRP: ${v.nrp}\nTanggal: ${fmtShort(v.tglBerangkat)} s/d ${fmtShort(v.tglKembali)} (${hari})\nTotal ${what}: ${rupiah(total)}\n\nSetelah dikirim, data tidak bisa diubah.`,
      ok: "Kirim", cancel: "Periksa lagi",
    }))) return;
    setBusy(true);
    const estimasi: Record<string, number> = {};
    for (const i of ESTIMASI_ITEMS) if (ticked[i.key]) estimasi[i.key] = digits(amount[i.key] ?? "");
    // optimistic: save in the background, go to the status page at once
    const kind = isTum ? "tum" : "st";
    const code = enqueue(kind, { ...v, ...(isTum ? { stCode: loaded?.code } : {}), estimasi, signature: pad.current!.toDataUrl() }, { nama: v.nama, nrp: v.nrp });
    celebrate();
    router.replace(`/${kind}/${code}?new=1`);
  }

  const E = (k: string) => errors[k];
  const inp = (k: keyof typeof v, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input type="text" value={v[k]} onChange={set(k)} {...extra} />
  );

  if (isTum && !loaded) {
    return (
      <div className="sheet">
        <h1>Form Tambahan Uang Muka (TUM)</h1>
        <p className="sub">Uang muka tambahan jika uang muka ST tidak cukup. Masukkan kode ST yang sudah disetujui</p>
        <form className="card" onSubmit={lookup} noValidate>
          <h2>Kode Surat Tugas</h2>
          <Field label="Kode ST" req error={lookupErr}>
            <input type="text" value={stCode} onChange={(e) => setStCode(e.target.value)} placeholder="ST-261216-AB12C" autoFocus autoCapitalize="characters" />
          </Field>
          <p className="sub">Hanya bisa diajukan satu kali per ST</p>
          {blocked && (
            <div className="notice warn" role="status">
              {blocked.text}{blocked.tum && <> Cek statusnya: <a href={`/tum/${blocked.tum}`}>{blocked.tum}</a></>}
            </div>
          )}
          <button className="btn" disabled={looking} aria-busy={looking}>Ambil data ST</button>
        </form>
        <div className="notice">
          <b>Lupa kode ST?</b> Hubungi admin, sebutkan nama dan NRP Anda.
          <div style={{ marginTop: 8 }}><WhatsAppButton message="Halo {admin}, saya ingin mengajukan Tambahan Uang Muka (TUM) tetapi lupa kode ST saya. Mohon dibantu. Nama saya: , NRP: " /></div>
        </div>
        {looking && <FormSkeleton />}
      </div>
    );
  }

  return (
    <form className="sheet" onSubmit={submit} onChange={() => setTouched(true)} noValidate>
      <h1>{isTum ? "Form Tambahan Uang Muka (TUM)" : "Form Permintaan Surat Tugas"}</h1>
      <p className="sub">Kolom bertanda <span style={{ color: "var(--bad)" }}>*</span> wajib diisi</p>
      {isTum && loaded && (
        <div className="notice" role="status">
          Data diambil dari Surat Tugas <b>{loaded.code}</b>. Periksa dan ubah bila perlu, lalu isi nominal tambahan uang mukanya.
          {" "}TUM hanya bisa diajukan satu kali
        </div>
      )}

      <div className="card">
        <h2>Data karyawan</h2>
        <div className="grid four">
          <Field label="NRP" req error={E("nrp")}>{inp("nrp", { inputMode: "numeric", readOnly: isTum })}</Field>
          <Field label="Nama" req wide error={E("nama")}>{inp("nama", { autoComplete: "name", readOnly: isTum })}</Field>
          <Field label="Golongan">{inp("golongan")}</Field>
          <Field label="Jabatan" req wide error={E("jabatan")}>{inp("jabatan")}</Field>
          <Field label="Divisi" req error={E("divisi")}>{inp("divisi")}</Field>
          <Field label="Department" req error={E("department")}>{inp("department")}</Field>
        </div>
      </div>

      <div className="card">
        <h2>Tujuan dinas</h2>
        <div className="grid">
          <Field label="Perusahaan tujuan" req error={E("perusahaanTujuan")}>{inp("perusahaanTujuan")}</Field>
          <Field label="Keperluan dinas" req error={E("keperluanDinas")}>{inp("keperluanDinas")}</Field>
          <Field label="Daerah / negara tujuan" req error={E("daerahTujuan")}>{inp("daerahTujuan")}</Field>
          <Field label="Serial number / SR">{inp("serialNumber")}</Field>
        </div>
        <div className="grid three">
          <Field label="Tanggal berangkat" req error={E("tglBerangkat")}>
            <input type="date" value={v.tglBerangkat} onChange={set("tglBerangkat")} />
          </Field>
          <Field label="Tanggal kembali" req error={E("tglKembali")}>
            <input type="date" value={v.tglKembali} min={v.tglBerangkat || undefined} onChange={set("tglKembali")} />
          </Field>
          <Field label="Jumlah hari"><input type="text" value={hari} readOnly placeholder="Otomatis" /></Field>
          <Field label="Beban"><input type="text" value="PERUSAHAAN" readOnly /></Field>
          <Field label="Status job"><input type="text" value="FIELD" readOnly /></Field>
        </div>
        {dateWarning && <div className="notice warn" role="status">{dateWarning}</div>}
        <Field label="Penjelasan tujuan (opsional, tampil di kotak di samping Status Job)">
          <textarea rows={2} value={v.statusJobKeterangan} onChange={set("statusJobKeterangan")} maxLength={200} />
        </Field>
      </div>

      <div className="card">
        <h2>{isTum ? "Rincian tambahan uang muka" : "Rincian estimasi perjalanan dinas"}</h2>
        <p className="sub">Centang yang dibutuhkan (minimal satu), lalu isi nominalnya</p>
        {E("estimasi") && <div className="err">{E("estimasi")}</div>}
        <div className="chks">
        {ESTIMASI_ITEMS.map((it) => (
          <div className="chk" key={it.key}>
            <label>
              <input
                type="checkbox" checked={!!ticked[it.key]}
                onChange={(e) => setTicked((p) => ({ ...p, [it.key]: e.target.checked }))}
              />
              {it.label}
            </label>
            <div className={E(`amt_${it.key}`) ? "amt invalid" : "amt"}>
              {ticked[it.key] && (
                <>
                  <div className="rp">
                    <span>Rp</span>
                    <input
                      type="text" inputMode="numeric" placeholder="0" aria-label={`Nominal ${it.label}`} autoFocus
                      value={amount[it.key] ? digits(amount[it.key]!).toLocaleString("id-ID") : ""}
                      onChange={(e) => setAmount((p) => ({ ...p, [it.key]: e.target.value }))}
                    />
                  </div>
                  {E(`amt_${it.key}`) && <div className="err">{E(`amt_${it.key}`)}</div>}
                </>
              )}
            </div>
          </div>
        ))}
        </div>
        <div className="total" style={over ? { color: "var(--bad)" } : undefined}><span>Total {isTum ? "tambahan uang muka" : "estimasi"}</span><span>{rupiah(total)}</span></div>
        {over && <div className="err" role="alert">{limitMsg()}</div>}
      </div>

      <div className="card">
        <h2>Tanda tangan pelaksana tugas</h2>
        <p className="sub">Nama di bawah tanda tangan akan terisi otomatis: <b>{v.nama ? `(${v.nama.toUpperCase()})` : "(nama Anda)"}</b></p>
        <SignaturePad ref={pad} onChange={() => setTouched(true)} />
        {E("signature") && <div className="err">{E("signature")}</div>}
      </div>

      {fatal && <div className="notice bad" role="alert">{fatal}</div>}
      <button className="btn" disabled={busy}>{busy ? "Mengirim…" : isTum ? "Kirim Tambahan Uang Muka" : "Kirim Surat Tugas"}</button>
    </form>
  );
}
