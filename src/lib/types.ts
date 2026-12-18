/** Shared domain types and constants (usable on both server and client). */

/** The three people who sign besides the submitter. Who fills each role is kept in the
 *  store (admin menu "Penanggung jawab"), so a change of staff needs no code change. */
export type SignerRole = "checker" | "spv" | "head";
export interface Signer {
  /** Name as it should read; printed in capitals on the forms. */
  name: string;
  /** Stored file id of the signature (transparent PNG). */
  signatureFileId?: string;
  /** SPV only: the short paraf used on the Surat Tugas / TUM. */
  parafFileId?: string;
  /** Admin role only: WhatsApp number in international form without "+" (62...), used by the "Chat admin" buttons. */
  phone?: string;
  updatedAt?: string;
}
export type Signers = Record<SignerRole, Signer>;
export const SIGNER_ROLES: { role: SignerRole; title: string; uses: string; paraf: boolean }[] = [
  { role: "checker", title: "Admin / Pemeriksa", uses: "Pemeriksa pertama di Deklarasi (nama + tanda tangan)", paraf: false },
  { role: "spv", title: "Supervisor (SPV)", uses: "Paraf di Surat Tugas & TUM (tanpa nama). Pemeriksa kedua di Deklarasi (nama + tanda tangan)", paraf: true },
  { role: "head", title: "Dept Head / Pemberi Tugas", uses: "Pemberi Tugas di Surat Tugas & TUM, Menyetujui di Deklarasi (nama + tanda tangan)", paraf: false },
];
/** Used only until the admin saves the first change. */
export const DEFAULT_SIGNERS: Signers = {
  checker: { name: "Maulyna Juniarti", phone: "6285609459604" },
  spv: { name: "Andi Wijaya" },
  head: { name: "Edy Saputra" },
};

/** Old fixed signature slots (kept so stored data and the old API keep working). */
export type SignatureKey = "andi_paraf" | "edy" | "maulyna" | "andi";
export const LEGACY_SLOTS: Record<SignatureKey, { role: SignerRole; kind: "signature" | "paraf" }> = {
  andi_paraf: { role: "spv", kind: "paraf" },
  edy: { role: "head", kind: "signature" },
  maulyna: { role: "checker", kind: "signature" },
  andi: { role: "spv", kind: "signature" },
};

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

/** Amount limits (Rupiah), checked in the forms and again on the server. */
export const ST_LIMIT = 5_000_000;
/** TUM (Tambahan Uang Muka): only one per ST, so this is the cap for the whole TUM. */
export const TUM_LIMIT = 3_000_000;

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

/** TUM = an extra advance on top of an approved ST: the same fields as the ST,
 *  the amounts are the extra money, plus the ST it belongs to. */
export interface TumData extends StData {
  stCode: string;
}

/** Deklarasi "Keperluan biaya" choices (dropdown); printed upper-case on the form. */
export const KEPERLUAN_BIAYA = ["UPD", "Hotel", "Transport", "BBM", "Laundry", "UT School", "Cuci Mobil", "E-Toll", "Consumable", "Lainnya"] as const;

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

export type DocType = "st" | "tum" | "deklarasi";

export interface Approval {
  by: string;
  at: string;
  /** Who held the role when this was stamped, and the exact image used. A signed document
   *  keeps these even after the admin changes the person or the signature later. */
  name?: string;
  fileId?: string;
}
export interface RecordBase<T, S extends string> {
  code: string;
  type: DocType;
  status: S;
  createdAt: string;
  updatedAt: string;
  data: T;
  /** file id of the submitter's drawn signature (private) */
  signatureFileId: string;
  approvals: Record<string, Approval>;
  rejectNote?: string;
  /** Saved copy of the finished PDF (approved, or as it stood when rejected). Kept forever. */
  finalPdfFileId?: string;
  /** Set by the daily Apps Script cleanup once the uploads (submitter signature, receipts)
   *  were deleted, 30 days after submission. The data and the final PDF stay. */
  purgedAt?: string;
}
export type StRecord = RecordBase<StData, StStatus>;
export type TumRecord = RecordBase<TumData, StStatus>;
export type DeklarasiRecord = RecordBase<DeklarasiData, DklStatus>;
export type AnyRecord = StRecord | TumRecord | DeklarasiRecord;
