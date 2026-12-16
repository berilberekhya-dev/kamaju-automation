import crypto from "node:crypto";
import { todayJakarta } from "./format";
import { getStore } from "./store";
import {
  AnyRecord, DeklarasiRecord, DklStatus, SignatureKey, StRecord, StStatus,
} from "./types";
import type { DeklarasiInput, StInput } from "./schemas";
import { renderStPdf, totalEstimasi } from "./pdf/st";
import { renderDeklarasiPdf, AttachmentFile } from "./pdf/deklarasi";


const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(prefix: "ST" | "DKL"): string {
  const d = todayJakarta().replace(/-/g, "").slice(2);
  let r = "";
  const bytes = crypto.randomBytes(5);
  for (const b of bytes) r += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${d}-${r}`;
}

export function dataUrlToBytes(url: string): Uint8Array {
  return new Uint8Array(Buffer.from(url.split(",")[1], "base64"));
}
const nowIso = () => new Date().toISOString();

// ---- approval chains ----------------------------------------------------------------
export const CHAINS = {
  st: [
    { step: "spv", label: "Paraf Andi Wijaya (SPV)", sig: "andi_paraf" as SignatureKey, status: "SPV_OK" as StStatus },
    { step: "edy", label: "Tanda tangan Edy Saputra", sig: "edy" as SignatureKey, status: "APPROVED" as StStatus },
  ],
  deklarasi: [
    { step: "maulyna", label: "Maulyna Juniarti (Pemeriksa)", sig: "maulyna" as SignatureKey, status: "MAULYNA_OK" as DklStatus },
    { step: "andi", label: "Andi Wijaya (Pemeriksa)", sig: "andi" as SignatureKey, status: "ANDI_OK" as DklStatus },
    { step: "edy", label: "Edy Saputra (Menyetujui)", sig: "edy" as SignatureKey, status: "APPROVED" as DklStatus },
  ],
};

export function nextStep(rec: AnyRecord) {
  return CHAINS[rec.type].find((s) => !rec.approvals[s.step]) ?? null;
}

// ---- signatures kept by the admin ----------------------------------------------------
export async function getSignature(key: SignatureKey): Promise<Uint8Array | undefined> {
  const store = getStore();
  const id = await store.getSetting(`sig:${key}`);
  if (!id) return undefined;
  return (await store.getFile(id))?.bytes;
}
export async function signatureStatus(): Promise<Record<SignatureKey, boolean>> {
  const store = getStore();
  const keys: SignatureKey[] = ["andi_paraf", "edy", "maulyna", "andi"];
  const out = {} as Record<SignatureKey, boolean>;
  for (const k of keys) out[k] = !!(await store.getSetting(`sig:${k}`));
  return out;
}

// ---- create ---------------------------------------------------------------------------
export async function createSt(input: StInput): Promise<StRecord> {
  const store = getStore();
  const { signature, ...fields } = input;
  const estimasi: StRecord["data"]["estimasi"] = {};
  for (const [k, v] of Object.entries(fields.estimasi)) if (typeof v === "number" && v > 0) estimasi[k as keyof typeof estimasi] = v;
  const signatureFileId = await store.putFile("ttd-pelaksana.png", "image/png", dataUrlToBytes(signature));
  const rec: StRecord = {
    code: newCode("ST"),
    type: "st",
    status: "SUBMITTED",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    data: { ...fields, estimasi },
    signatureFileId,
    approvals: {},
  };
  await store.putRecord(rec);
  return rec;
}

export async function createDeklarasi(input: DeklarasiInput): Promise<DeklarasiRecord> {
  const store = getStore();
  const st = (await store.getRecord(input.stCode.trim().toUpperCase())) as StRecord | null;
  if (!st || st.type !== "st") throw new HttpError(404, "Kode ST tidak ditemukan");
  if (st.status !== "APPROVED") throw new HttpError(409, "Surat Tugas ini belum disetujui, deklarasi belum bisa dibuat");
  const existing = (await store.listRecords("deklarasi")) as DeklarasiRecord[];
  if (existing.some((d) => d.data.stCode === st.code && d.status !== "REJECTED")) {
    throw new HttpError(409, "Deklarasi untuk ST ini sudah pernah dikirim");
  }
  const { signature, ...fields } = input;
  const signatureFileId = await store.putFile("ttd-pelaksana.png", "image/png", dataUrlToBytes(signature));
  const rec: DeklarasiRecord = {
    code: newCode("DKL"),
    type: "deklarasi",
    status: "SUBMITTED",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    data: {
      ...fields,
      stCode: st.code,
      uangMuka: totalEstimasi(st.data), // "Jumlah Uang Muka" = estimate published by the ST
      tempat: "Palembang",
    },
    signatureFileId,
    approvals: {},
  };
  await store.putRecord(rec);
  return rec;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---- approve / reject / undo ------------------------------------------------------------
export async function approve(code: string, step: string): Promise<AnyRecord> {
  const store = getStore();
  const rec = await store.getRecord(code);
  if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
  if (rec.status === "REJECTED") throw new HttpError(409, "Dokumen ini ditolak");
  const next = nextStep(rec);
  if (!next) throw new HttpError(409, "Semua persetujuan sudah selesai");
  if (next.step !== step) throw new HttpError(409, `Urutan salah. Langkah berikutnya: ${next.label}`);
  if (!(await store.getSetting(`sig:${next.sig}`))) {
    throw new HttpError(422, `Tanda tangan belum diunggah: ${next.label}. Unggah dulu di menu Tanda Tangan.`);
  }
  rec.approvals[next.step] = { by: "admin", at: nowIso() };
  (rec as { status: string }).status = next.status;
  rec.updatedAt = nowIso();
  await store.putRecord(rec);
  return rec;
}
export async function undoLast(code: string): Promise<AnyRecord> {
  const store = getStore();
  const rec = await store.getRecord(code);
  if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
  const chain = CHAINS[rec.type];
  const done = chain.filter((s) => rec.approvals[s.step]);
  const last = done[done.length - 1];
  if (!last) throw new HttpError(409, "Belum ada persetujuan untuk dibatalkan");
  delete rec.approvals[last.step];
  const prev = done[done.length - 2];
  (rec as { status: string }).status = prev ? prev.status : "SUBMITTED";
  rec.updatedAt = nowIso();
  await store.putRecord(rec);
  return rec;
}
export async function reject(code: string, note: string): Promise<AnyRecord> {
  const store = getStore();
  const rec = await store.getRecord(code);
  if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
  if (rec.status === "APPROVED") throw new HttpError(409, "Dokumen sudah disetujui penuh");
  (rec as { status: string }).status = "REJECTED";
  rec.rejectNote = note.slice(0, 300);
  rec.updatedAt = nowIso();
  await store.putRecord(rec);
  return rec;
}

// ---- PDFs ----------------------------------------------------------------------------------
export async function buildPdf(rec: AnyRecord): Promise<Uint8Array> {
  const store = getStore();
  const own = (await store.getFile(rec.signatureFileId))?.bytes;
  if (rec.type === "st") {
    const r = rec as StRecord;
    return renderStPdf(r.data, {
      pelaksana: own,
      paraf: r.approvals.spv ? await getSignature("andi_paraf") : undefined,
      edy: r.approvals.edy ? await getSignature("edy") : undefined,
    });
  }
  const r = rec as DeklarasiRecord;
  const attachments: AttachmentFile[] = [];
  for (const a of r.data.attachments) {
    const f = await store.getFile(a.fileId);
    if (!f) continue;
    const line = a.line ? r.data.lines[a.line - 1] : undefined;
    attachments.push({
      name: a.name,
      mime: f.mime,
      bytes: f.bytes,
      caption: line ? `Baris ${a.line}: ${line.keperluan}` : a.name,
    });
  }
  return renderDeklarasiPdf(
    r.data,
    {
      pelaksana: own,
      maulyna: r.approvals.maulyna ? await getSignature("maulyna") : undefined,
      andi: r.approvals.andi ? await getSignature("andi") : undefined,
      edy: r.approvals.edy ? await getSignature("edy") : undefined,
    },
    { tanggalSurat: toJakartaDate(r.createdAt), attachments },
  );
}
function toJakartaDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(iso));
}

/** What the public status page may see: no signature ids, no file ids. */
export function publicView(rec: AnyRecord) {
  return {
    code: rec.code,
    type: rec.type,
    status: rec.status,
    nama: rec.data.nama,
    nrp: rec.data.nrp,
    createdAt: rec.createdAt,
    approvals: Object.fromEntries(Object.entries(rec.approvals).map(([k, v]) => [k, { at: v.at }])),
    steps: CHAINS[rec.type].map((s) => ({ step: s.step, label: s.label, done: !!rec.approvals[s.step] })),
    rejectNote: rec.rejectNote,
    canDownload: rec.status === "APPROVED",
  };
}
