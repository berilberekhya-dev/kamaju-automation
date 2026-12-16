import { z } from "zod";
import { ESTIMASI_ITEMS } from "./types";

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid");
const txt = (max = 120) => z.string().trim().max(max);
const req = (label: string, max = 120) => txt(max).min(1, `${label} wajib diisi`);

/** data-URL PNG of the drawn signature (client canvas) */
export const signatureDataUrl = z
  .string()
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Tanda tangan wajib diisi")
  .max(400_000, "Tanda tangan terlalu besar");

const estimasiShape = Object.fromEntries(ESTIMASI_ITEMS.map((i) => [i.key, z.number().int().min(1).max(10_000_000_000).optional()]));

export const stInput = z
  .object({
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
  })
  .refine((v) => v.tglKembali >= v.tglBerangkat, { path: ["tglKembali"], message: "Tanggal kembali tidak boleh sebelum tanggal berangkat" })
  .refine((v) => Object.values(v.estimasi).some((n) => typeof n === "number" && n > 0), {
    path: ["estimasi"],
    message: "Centang minimal satu rincian estimasi dan isi nominalnya",
  });
export type StInput = z.infer<typeof stInput>;

export const destinationInput = z
  .object({ nama: req("Cabang/site/kota tujuan", 60), mulai: iso, selesai: iso })
  .refine((v) => v.selesai >= v.mulai, { path: ["selesai"], message: "Tanggal selesai tidak boleh sebelum tanggal mulai" });

export const lineInput = z.object({
  tanggal: iso,
  lokasi: req("Lokasi", 60),
  keperluan: req("Keperluan biaya", 80),
  total: z.number().int().min(1, "Total biaya wajib diisi").max(10_000_000_000),
  keterangan: txt(300).optional(),
});

export const deklarasiInput = z.object({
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
