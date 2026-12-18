import crypto from "node:crypto";
import { after } from "next/server";
import { todayJakarta } from "./format";
import { getStore } from "./store";
import {
  AnyRecord, DeklarasiRecord, DocType, Signers, SignerRole, StRecord, StStatus, TumRecord, TUM_LIMIT,
} from "./types";
import { fileIdOf, getSigners } from "./signers";
import type { DeklarasiInput, StInput, TumInput } from "./schemas";
import { renderStPdf, totalEstimasi } from "./pdf/st";
import { renderDeklarasiPdf, AttachmentFile } from "./pdf/deklarasi";


const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(prefix: "ST" | "TUM" | "DKL"): string {
  const d = todayJakarta().replace(/-/g, "").slice(2);
  let r = "";
  const bytes = crypto.randomBytes(5);
  for (const b of bytes) r += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${d}-${r}`;
}

/** The client picks its own code (so it can show it before the save finishes). Same code again
 *  = the same submit retried: return what was saved instead of saving twice. */
const codeFor = (prefix: "ST" | "TUM" | "DKL", c?: string) => (c?.startsWith(prefix + "-") ? c : newCode(prefix));
async function savedBefore<T extends AnyRecord>(prefix: "ST" | "TUM" | "DKL", type: DocType, c?: string) {
  if (!c?.startsWith(prefix + "-")) return null;
  const r = await getStore().getRecord(c, { fresh: true });
  return r && r.type === type ? (r as T) : null;
}

/** Run after the answer is sent (outside a request, e.g. in scripts, run it now). */
async function defer(fn: () => Promise<unknown>) {
  try { after(fn); } catch { await fn(); }
}

export function dataUrlToBytes(url: string): Uint8Array {
  return new Uint8Array(Buffer.from(url.split(",")[1], "base64"));
}
const nowIso = () => new Date().toISOString();

// ---- approval chains ----------------------------------------------------------------
// Each step names a role (who) and which of that person's images it stamps. The person
// holding the role comes from the admin's settings (see signers.ts).
type Step<S> = { step: string; role: SignerRole; kind: "signature" | "paraf"; what: string; status: S };
const ST_CHAIN: Step<StStatus>[] = [
  { step: "spv", role: "spv", kind: "paraf", what: "Paraf SPV", status: "SPV_OK" },
  { step: "edy", role: "head", kind: "signature", what: "Tanda tangan Pemberi Tugas", status: "APPROVED" },
];
export const CHAINS: Record<DocType, Step<string>[]> = {
  st: ST_CHAIN,
  tum: ST_CHAIN, // a TUM is signed exactly like its ST
  deklarasi: [
    { step: "maulyna", role: "checker", kind: "signature", what: "Pemeriksa 1", status: "MAULYNA_OK" },
    { step: "andi", role: "spv", kind: "signature", what: "Pemeriksa 2", status: "ANDI_OK" },
    { step: "edy", role: "head", kind: "signature", what: "Menyetujui", status: "APPROVED" },
  ],
};

export function nextStep(rec: AnyRecord) {
  return CHAINS[rec.type].find((s) => !rec.approvals[s.step]) ?? null;
}
/** Name for a step: whoever stamped it, otherwise whoever holds the role now. */
export const nameFor = (rec: AnyRecord, step: Step<string>, signers: Signers) =>
  rec.approvals[step.step]?.name ?? signers[step.role].name;
export const stepLabel = (rec: AnyRecord, step: Step<string>, signers: Signers) => `${step.what} (${nameFor(rec, step, signers)})`;
/** The chain of one record, with names, for screens. */
export function chainView(rec: AnyRecord, signers: Signers) {
  return CHAINS[rec.type].map((s) => ({ step: s.step, label: stepLabel(rec, s, signers), at: rec.approvals[s.step]?.at ?? null }));
}

// ---- create ---------------------------------------------------------------------------
export async function createSt(input: StInput): Promise<StRecord> {
  const again = await savedBefore<StRecord>("ST", "st", input.code);
  if (again) return again;
  const store = getStore();
  const { signature, code, ...fields } = input;
  const estimasi: StRecord["data"]["estimasi"] = {};
  for (const [k, v] of Object.entries(fields.estimasi)) if (typeof v === "number" && v > 0) estimasi[k as keyof typeof estimasi] = v;
  const signatureFileId = await store.putFile("ttd-pelaksana.png", "image/png", dataUrlToBytes(signature));
  const rec: StRecord = {
    code: codeFor("ST", code),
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

/** All TUMs filed against one ST (any status). */
export async function tumsOf(stCode: string, fresh = false): Promise<TumRecord[]> {
  const all = (await getStore().listRecords("tum", { fresh })) as TumRecord[];
  return all.filter((t) => t.data.stCode === stCode);
}
/** Uang muka the employee actually received: the ST estimate plus every fully approved TUM. */
export const uangMukaOf = (st: StRecord, tums: TumRecord[]) =>
  totalEstimasi(st.data) + tums.filter((t) => t.status === "APPROVED").reduce((a, t) => a + totalEstimasi(t.data), 0);

export async function createTum(input: TumInput): Promise<TumRecord> {
  const again = await savedBefore<TumRecord>("TUM", "tum", input.code);
  if (again) return again;
  const store = getStore();
  const st = (await store.getRecord(input.stCode.trim().toUpperCase())) as StRecord | null;
  if (!st || st.type !== "st") throw new HttpError(404, "Kode ST tidak ditemukan");
  if (st.status !== "APPROVED") throw new HttpError(409, "Surat Tugas ini belum disetujui, TUM belum bisa dibuat");
  const deklarasi = (await store.listRecords("deklarasi", { fresh: true })) as DeklarasiRecord[];
  if (deklarasi.some((d) => d.data.stCode === st.code && d.status !== "REJECTED")) {
    throw new HttpError(409, "Deklarasi untuk ST ini sudah dikirim, TUM tidak bisa ditambahkan lagi");
  }
  const { signature, stCode: _c, code, ...fields } = input;
  void _c;
  const estimasi: TumRecord["data"]["estimasi"] = {};
  for (const [k, v] of Object.entries(fields.estimasi)) if (typeof v === "number" && v > 0) estimasi[k as keyof typeof estimasi] = v;
  // one TUM per ST (a rejected one may be sent again)
  const open = (await tumsOf(st.code, true)).find((t) => t.status !== "REJECTED");
  if (open) throw new HttpError(409, `TUM untuk ST ini sudah pernah dikirim (${open.code}). TUM hanya bisa diajukan satu kali.`);
  if (totalEstimasi({ estimasi }) > TUM_LIMIT) {
    throw new HttpError(422, `Total TUM maksimal Rp ${TUM_LIMIT.toLocaleString("id-ID")}`);
  }
  const signatureFileId = await store.putFile("ttd-pelaksana.png", "image/png", dataUrlToBytes(signature));
  const rec: TumRecord = {
    code: codeFor("TUM", code),
    type: "tum",
    status: "SUBMITTED",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    // the person is the one on the ST; everything else may be updated for the extra advance
    data: { ...fields, nrp: st.data.nrp, nama: st.data.nama, estimasi, stCode: st.code },
    signatureFileId,
    approvals: {},
  };
  await store.putRecord(rec);
  return rec;
}

export async function createDeklarasi(input: DeklarasiInput): Promise<DeklarasiRecord> {
  const again = await savedBefore<DeklarasiRecord>("DKL", "deklarasi", input.code);
  if (again) return again;
  const store = getStore();
  const st = (await store.getRecord(input.stCode.trim().toUpperCase())) as StRecord | null;
  if (!st || st.type !== "st") throw new HttpError(404, "Kode ST tidak ditemukan");
  if (st.status !== "APPROVED") throw new HttpError(409, "Surat Tugas ini belum disetujui, deklarasi belum bisa dibuat");
  const existing = (await store.listRecords("deklarasi", { fresh: true })) as DeklarasiRecord[];
  if (existing.some((d) => d.data.stCode === st.code && d.status !== "REJECTED")) {
    throw new HttpError(409, "Deklarasi untuk ST ini sudah pernah dikirim");
  }
  const { signature, code, ...fields } = input;
  const signatureFileId = await store.putFile("ttd-pelaksana.png", "image/png", dataUrlToBytes(signature));
  const rec: DeklarasiRecord = {
    code: codeFor("DKL", code),
    type: "deklarasi",
    status: "SUBMITTED",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    data: {
      ...fields,
      stCode: st.code,
      uangMuka: uangMukaOf(st, await tumsOf(st.code)), // "Jumlah Uang Muka" = ST estimate + approved TUMs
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
  const [rec, signers] = await Promise.all([store.getRecord(code, { fresh: true }), getSigners()]);
  if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
  if (rec.status === "REJECTED") throw new HttpError(409, "Dokumen ini ditolak");
  const next = nextStep(rec);
  if (!next) throw new HttpError(409, "Semua persetujuan sudah selesai");
  if (next.step !== step) throw new HttpError(409, `Urutan salah. Langkah berikutnya: ${stepLabel(rec, next, signers)}`);
  const person = signers[next.role];
  const fileId = fileIdOf(person, next.kind);
  if (!fileId) {
    throw new HttpError(422, `${next.kind === "paraf" ? "Paraf" : "Tanda tangan"} ${person.name} belum ada. Isi dulu di menu Penanggung Jawab`);
  }
  // remember who signed and with which image: later changes of staff don't touch this document
  rec.approvals[next.step] = { by: "admin", at: nowIso(), name: person.name, fileId };
  (rec as { status: string }).status = next.status;
  rec.updatedAt = nowIso();
  await store.putRecord(rec);
  // the saved final PDF is made after the answer is sent: the admin does not wait for it
  if (rec.status === "APPROVED") await defer(() => saveFinalPdf(rec));
  return rec;
}
export async function undoLast(code: string): Promise<AnyRecord> {
  const store = getStore();
  const rec = await store.getRecord(code, { fresh: true });
  if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
  const chain = CHAINS[rec.type];
  const done = chain.filter((s) => rec.approvals[s.step]);
  const last = done[done.length - 1];
  if (!last) throw new HttpError(409, "Belum ada persetujuan untuk dibatalkan");
  if (rec.purgedAt) throw new HttpError(409, "Lampiran dokumen ini sudah dihapus (lebih dari 30 hari), persetujuan tidak bisa dibatalkan");
  delete rec.approvals[last.step];
  delete rec.finalPdfFileId; // no longer final; a new copy is saved when it is finished again
  const prev = done[done.length - 2];
  (rec as { status: string }).status = prev ? prev.status : "SUBMITTED";
  rec.updatedAt = nowIso();
  await store.putRecord(rec);
  return rec;
}
export async function reject(code: string, note: string): Promise<AnyRecord> {
  const store = getStore();
  const rec = await store.getRecord(code, { fresh: true });
  if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
  if (rec.status === "APPROVED") throw new HttpError(409, "Dokumen sudah disetujui penuh");
  (rec as { status: string }).status = "REJECTED";
  rec.rejectNote = note.slice(0, 300);
  rec.updatedAt = nowIso();
  await store.putRecord(rec);
  await defer(() => saveFinalPdf(rec));
  return rec;
}

// ---- final PDF + 30-day cleanup ------------------------------------------------------------
// Uploads (submitter signature, receipts) are deleted by the Apps Script cleanup 30 days after
// submission, but only for documents that are finished and have this saved PDF. The PDF is
// what stays searchable and downloadable afterwards.
export const isFinished = (rec: AnyRecord) => rec.status === "APPROVED" || rec.status === "REJECTED";

/** Render and keep the finished PDF. Never throws: if it fails now, the next download retries. */
export async function saveFinalPdf(rec: AnyRecord): Promise<Uint8Array | null> {
  try {
    const bytes = await renderPdf(rec);
    const store = getStore();
    const id = await store.putFile(`${rec.code}.pdf`, "application/pdf", bytes, "final");
    // re-read so a parallel change is not overwritten
    const cur = (await store.getRecord(rec.code, { fresh: true })) ?? rec;
    if (cur.status !== rec.status) return bytes;
    cur.finalPdfFileId = id;
    await store.putRecord(cur);
    rec.finalPdfFileId = id;
    return bytes;
  } catch (e) {
    console.error("saveFinalPdf failed", rec.code, e);
    return null;
  }
}

// ---- PDFs ----------------------------------------------------------------------------------
/** Image for a stamped step: the one recorded at approval time (older records: the current one). */
async function stampImage(rec: AnyRecord, step: string, signers: Signers): Promise<Uint8Array | undefined> {
  const a = rec.approvals[step];
  if (!a) return undefined;
  const s = CHAINS[rec.type].find((x) => x.step === step)!;
  const id = a.fileId ?? fileIdOf(signers[s.role], s.kind);
  return id ? (await getStore().getFile(id))?.bytes : undefined;
}
function nameOf(rec: AnyRecord, step: string, signers: Signers) {
  return nameFor(rec, CHAINS[rec.type].find((x) => x.step === step)!, signers);
}

/** The PDF for downloads: the saved final copy once the document is finished, otherwise
 *  drawn fresh from the data. Finished documents without a saved copy (older ones) get one now. */
export async function buildPdf(rec: AnyRecord): Promise<Uint8Array> {
  if (isFinished(rec)) {
    if (rec.finalPdfFileId) {
      const f = await getStore().getFile(rec.finalPdfFileId);
      if (f) return f.bytes;
    }
    if (!rec.purgedAt) {
      const saved = await saveFinalPdf(rec);
      if (saved) return saved;
    }
  }
  return renderPdf(rec);
}

async function renderPdf(rec: AnyRecord): Promise<Uint8Array> {
  const store = getStore();
  const signers = await getSigners();
  if (rec.type === "st" || rec.type === "tum") {
    const r = rec as StRecord | TumRecord;
    // the images come from Drive: fetch them side by side
    const [own, paraf, edy] = await Promise.all([store.getFile(rec.signatureFileId), stampImage(r, "spv", signers), stampImage(r, "edy", signers)]);
    return renderStPdf(
      r.data,
      { pelaksana: own?.bytes, paraf, edy },
      { pemberiTugas: nameOf(r, "edy", signers), ...(r.type === "tum" ? { tumOf: (r as TumRecord).data.stCode } : {}) },
    );
  }
  const r = rec as DeklarasiRecord;
  const [ownFile, maulyna, andi, edy, files] = await Promise.all([
    store.getFile(rec.signatureFileId),
    stampImage(r, "maulyna", signers), stampImage(r, "andi", signers), stampImage(r, "edy", signers),
    Promise.all(r.data.attachments.map((a) => store.getFile(a.fileId))),
  ]);
  const attachments: AttachmentFile[] = [];
  r.data.attachments.forEach((a, i) => {
    const f = files[i];
    if (!f) return;
    const line = a.line ? r.data.lines[a.line - 1] : undefined;
    attachments.push({
      name: a.name,
      mime: f.mime,
      bytes: f.bytes,
      caption: line ? `Baris ${a.line}: ${line.keperluan}` : a.name,
    });
  });
  return renderDeklarasiPdf(
    r.data,
    { pelaksana: ownFile?.bytes, maulyna, andi, edy },
    {
      tanggalSurat: toJakartaDate(r.createdAt),
      attachments,
      names: { maulyna: nameOf(r, "maulyna", signers), andi: nameOf(r, "andi", signers), edy: nameOf(r, "edy", signers) },
    },
  );
}
function toJakartaDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(iso));
}

/** What the public status page may see: no signature ids, no file ids. */
export async function publicView(rec: AnyRecord, known?: Signers) {
  const signers = known ?? (await getSigners());
  return {
    code: rec.code,
    type: rec.type,
    status: rec.status,
    nama: rec.data.nama,
    nrp: rec.data.nrp,
    stCode: (rec.data as { stCode?: string }).stCode,
    createdAt: rec.createdAt,
    approvals: Object.fromEntries(Object.entries(rec.approvals).map(([k, v]) => [k, { at: v.at }])),
    steps: chainView(rec, signers).map((s) => ({ step: s.step, label: s.label, done: !!s.at })),
    rejectNote: rec.rejectNote,
    canDownload: rec.status === "APPROVED",
  };
}
