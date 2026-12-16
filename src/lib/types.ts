/** Shared domain types and constants (usable on both server and client). */

export const PEMBERI_TUGAS = "EDY SAPUTRA";
export const SPV_NAME = "ANDI WIJAYA"; // paraf only, the name is never printed at the paraf
export const DEKLARASI_APPROVERS = [
  { key: "maulyna", label: "Pemeriksa", name: "MAULYNA JUNIARTI" },
  { key: "andi", label: "Pemeriksa", name: "ANDI WIJAYA" },
  { key: "edy", label: "Menyetujui", name: "EDY SAPUTRA" },
] as const;

/** Keys of signature images the admin keeps in the system. */
export type SignatureKey = "andi_paraf" | "edy" | "maulyna" | "andi";
export const SIGNATURE_SLOTS: { key: SignatureKey; label: string; hint: string }[] = [
  { key: "andi_paraf", label: "Paraf Andi Wijaya (Surat Tugas)", hint: "Paraf singkat, dipasang di sebelah kotak Pemberi Tugas" },
  { key: "edy", label: "Tanda tangan Edy Saputra", hint: "Dipakai di Surat Tugas dan Deklarasi" },
  { key: "maulyna", label: "Tanda tangan Maulyna Juniarti", hint: "Pemeriksa pertama di Deklarasi" },
  { key: "andi", label: "Tanda tangan Andi Wijaya", hint: "Pemeriksa kedua di Deklarasi" },
];

export const ESTIMASI_ITEMS = [
  { key: "tiketGad", label: "Tiket by GAD" },
  { key: "tiket", label: "Tiket" },
  { key: "airportTax", label: "Airport Tax" },
  { key: "taksi", label: "Taksi" },
  { key: "tol", label: "Tol" },
  { key: "sewaKendaraan", label: "Sewa Kendaraan" },
  { key: "hotel", label: "Hotel" },
  { key: "upd", label: "UPD" },
  { key: "cutiPengganti", label: "Konvensasi Cuti Pengganti" },
  { key: "fiskal", label: "Fiskal" },
  { key: "bbmCop", label: "BBM/COP" },
  { key: "lainLain", label: "Lain-lain" },
] as const;
export type EstimasiKey = (typeof ESTIMASI_ITEMS)[number]["key"];

export type StStatus = "SUBMITTED" | "SPV_OK" | "APPROVED" | "REJECTED";
export type DklStatus = "SUBMITTED" | "MAULYNA_OK" | "ANDI_OK" | "APPROVED" | "REJECTED";

export interface StData {
  nrp: string;
  nama: string;
  golongan?: string;
  jabatan: string;
  divisi: string;
  department: string;
  perusahaanTujuan: string;
  keperluanDinas: string;
  serialNumber?: string;
  daerahTujuan: string;
  tglBerangkat: string; // YYYY-MM-DD
  tglKembali: string;
  statusJobKeterangan?: string;
  /** Only ticked items are present; value is the amount in Rupiah. */
  estimasi: Partial<Record<EstimasiKey, number>>;
}

export interface Destination {
  nama: string;
  mulai: string; // YYYY-MM-DD
  selesai: string;
}
export interface ExpenseLine {
  tanggal: string;
  lokasi: string;
  keperluan: string;
  total: number;
  keterangan?: string;
}
export interface AttachmentMeta {
  fileId: string;
  name: string;
  mime: string; // image/jpeg | image/png | application/pdf
  /** 1-based expense line this proof belongs to (optional). */
  line?: number;
}
export interface DeklarasiData {
  stCode: string;
  nrp: string;
  nama: string;
  divisi: string;
  department: string;
  statusJob: string;
  beban?: string;
  sr?: string;
  destinations: Destination[];
  keperluan: string;
  lines: ExpenseLine[];
  uangMuka: number;
  attachments: AttachmentMeta[];
  tempat: string; // "Palembang"
}

export interface Approval {
  by: string;
  at: string;
}
export interface RecordBase<T, S extends string> {
  code: string;
  type: "st" | "deklarasi";
  status: S;
  createdAt: string;
  updatedAt: string;
  data: T;
  /** file id of the submitter's drawn signature (private) */
  signatureFileId: string;
  approvals: Record<string, Approval>;
  rejectNote?: string;
}
export type StRecord = RecordBase<StData, StStatus>;
export type DeklarasiRecord = RecordBase<DeklarasiData, DklStatus>;
export type AnyRecord = StRecord | DeklarasiRecord;
