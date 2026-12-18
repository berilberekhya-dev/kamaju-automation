import { z } from "zod";
import { ESTIMASI_ITEMS, KEPERLUAN_BIAYA, ST_LIMIT, TUM_LIMIT } from "./types";

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid");
const txt = (max = 120) => z.string().trim().max(max);
const req = (label: string, max = 120) => txt(max).min(1, `${label} wajib diisi`);

/** data-URL PNG of the drawn signature (client canvas) */
export const signatureDataUrl = z
  .string()
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Tanda tangan wajib diisi")
  .max(400_000, "Tanda tangan terlalu besar");

const estimasiShape = Object.fromEntries(ESTIMASI_ITEMS.map((i) => [i.key, z.number().int().min(1).max(10_000_000_000).optional()]));

const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");
const estimasiTotal = (e: Record<string, number | undefined>) => Object.values(e).reduce<number>((a, b) => a + (b ?? 0), 0);

/** Optional client-made code, so a retried submit is recognised instead of saved twice. */
const clientCode = z.string().regex(/^(ST|TUM|DKL)-\d{6}-[A-HJ-NP-Z2-9]{5}$/).optional();

const stFields = z.object({
  code: clientCode,
  nrp: req("NRP", 20),
  nama: req("Nama"),
  golongan: txt(20).optional(),
  jabatan: req("Jabatan"),
  divisi: req("Divisi"),
  department: req("Department"),
  perusahaanTujuan: req("Perusahaan tujuan"),
  keperluanDinas: req("Keperluan dinas"),
  serialNumber: txt(60).optional(),
  daerahTujuan: req("Daerah / negara tujuan"),
  tglBerangkat: iso,
  tglKembali: iso,
  statusJobKeterangan: txt(200).optional(),
  estimasi: z.object(estimasiShape),
  signature: signatureDataUrl,
});

/** Shared rules of the ST and the TUM, with the amount cap of each. */
function withRules<T extends z.ZodType<z.infer<typeof stFields>>>(schema: T, limit: number, what: string) {
  return schema
    .refine((v) => v.tglKembali >= v.tglBerangkat, { path: ["tglKembali"], message: "Tanggal kembali tidak boleh sebelum tanggal berangkat" })
    .refine((v) => Object.values(v.estimasi).some((n) => typeof n === "number" && n > 0), {
      path: ["estimasi"],
      message: "Centang minimal satu rincian estimasi dan isi nominalnya",
    })
    .refine((v) => estimasiTotal(v.estimasi) <= limit, {
      path: ["estimasi"],
      message: `Total ${what} maksimal ${rp(limit)}`,
    });
}

export const stInput = withRules(stFields, ST_LIMIT, "estimasi Surat Tugas");
export type StInput = z.infer<typeof stInput>;

export const tumInput = withRules(stFields.extend({ stCode: req("Kode ST", 30) }), TUM_LIMIT, "Tambahan Uang Muka");
export type TumInput = z.infer<typeof tumInput>;

export const destinationInput = z
  .object({ nama: req("Cabang/site/kota tujuan", 60), mulai: iso, selesai: iso })
  .refine((v) => v.selesai >= v.mulai, { path: ["selesai"], message: "Tanggal selesai tidak boleh sebelum tanggal mulai" });

export const lineInput = z.object({
  tanggal: iso,
  lokasi: req("Lokasi", 60),
  keperluan: z.enum(KEPERLUAN_BIAYA, { error: "Pilih keperluan biaya" }),
  total: z.number().int().min(1, "Total biaya wajib diisi").max(10_000_000_000),
  keterangan: req("Keterangan", 300),
});

export const deklarasiInput = z.object({
  code: clientCode,
  stCode: req("Kode ST", 30),
  nrp: req("NRP", 20),
  nama: req("Nama"),
  divisi: req("Divisi"),
  department: req("Department"),
  statusJob: req("Status job", 40),
  beban: txt(40).optional(),
  sr: txt(60).optional(),
  destinations: z.array(destinationInput).min(1, "Isi minimal satu tujuan").max(4),
  keperluan: req("Keperluan", 200),
  lines: z.array(lineInput).min(1, "Isi minimal satu baris pengeluaran").max(40),
  attachments: z
    .array(
      z.object({
        fileId: z.string().regex(/^[A-Za-z0-9_-]{6,80}$/),
        name: txt(120),
        mime: z.enum(["image/jpeg", "image/png", "application/pdf"]),
        line: z.number().int().min(1).max(40).optional(),
      }),
    )
    .max(40),
  signature: signatureDataUrl,
});
export type DeklarasiInput = z.infer<typeof deklarasiInput>;
