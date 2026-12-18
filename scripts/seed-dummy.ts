/* Adds dummy cases to the local store (./.data) for clicking through the app:
 * 5 ST/Deklarasi cases, plus 6 TUM cases. Each set is added only if it is not there yet.
 * Usage: npx tsx scripts/seed-dummy.ts   (local only; refuses to run against Google) */
import zlib from "node:zlib";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { deklarasiInput, stInput, tumInput } from "../src/lib/schemas";
import { approve, createDeklarasi, createSt, createTum, reject } from "../src/lib/service";
import { getSigners, updateSigner } from "../src/lib/signers";
import { localStore } from "../src/lib/store/local";

type Pt = [number, number];

/** Minimal RGBA PNG made of thick polylines. */
function png(w: number, h: number, lines: Pt[][], pen: number, ink: number[], paper = [255, 255, 255, 0]): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(paper, y * (1 + w * 4) + 1 + x * 4);
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [[x0, y0], [x1, y1]] = [l[i - 1], l[i]];
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) || 1;
    for (let t = 0; t <= n; t++) for (let dy = -pen; dy <= pen; dy++) for (let dx = -pen; dx <= pen; dx++) {
      const x = Math.round(x0 + ((x1 - x0) * t) / n + dx), y = Math.round(y0 + ((y1 - y0) * t) / n + dy);
      if (dx * dx + dy * dy <= pen * pen && x >= 0 && y >= 0 && x < w && y < h) raw.set(ink, y * (1 + w * 4) + 1 + x * 4);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
/** The word CONTOH as polylines, so nobody mistakes a sample for a real signature or receipt. */
function contoh(x: number, y: number, s: number): Pt[][] {
  const glyph: Record<string, Pt[][]> = {
    C: [[[3, 0], [1, 0], [0, 1], [0, 4], [1, 5], [3, 5]]], O: [[[1, 0], [2, 0], [3, 1], [3, 4], [2, 5], [1, 5], [0, 4], [0, 1], [1, 0]]],
    N: [[[0, 5], [0, 0], [3, 5], [3, 0]]], T: [[[0, 0], [3, 0]], [[1.5, 0], [1.5, 5]]], H: [[[0, 0], [0, 5]], [[3, 0], [3, 5]], [[0, 2.5], [3, 2.5]]],
  };
  return [..."CONTOH"].flatMap((c, i) => glyph[c].map((l) => l.map(([px, py]): Pt => [x + (i * 4 + px) * s, y + py * s])));
}
const INK = [10, 31, 102, 255];
const wave = (seed: number, y: number): Pt[] => Array.from({ length: 60 }, (_, i) => [20 + i * 6, y + Math.sin(i * (0.35 + seed * 0.07)) * (34 - i * 0.4) + Math.cos(i * 0.9 + seed) * 8]);
const signature = (seed: number) => "data:image/png;base64," + png(400, 120, [wave(seed, 58)], 2, INK).toString("base64");
const adminSignature = (seed: number) => png(400, 160, [wave(seed, 50), ...contoh(90, 108, 9)], 2, INK);
const photo = () => png(480, 640, [...contoh(80, 60, 14), ...Array.from({ length: 9 }, (_, i): Pt[] => [[70, 210 + i * 42], [i % 3 ? 410 : 280, 210 + i * 42]])], 3, [60, 60, 60, 255], [246, 243, 234, 255]);
async function receiptPdf(text: string) {
  const d = await PDFDocument.create();
  d.addPage([300, 420]).drawText(`CONTOH NOTA\n\n${text}`, { x: 40, y: 340, size: 16, lineHeight: 22, font: await d.embedFont(StandardFonts.Helvetica) });
  return Buffer.from(await d.save());
}

const person = (n: number, nama: string) => ({ nrp: `99900000${n}`, nama: `DUMMY ${nama}`, jabatan: "Mekanik", divisi: "SVC", department: "Service", signature: signature(n) });
const st = (d: object) => createSt(stInput.parse({ keperluanDinas: "Jobsite", perusahaanTujuan: "PT Contoh Tambang Jaya", ...d }));
async function approvedSt(d: object) {
  const r = await st(d);
  for (const s of ["spv", "edy"]) await approve(r.code, s);
  return r;
}
type Line = [tanggal: string, lokasi: string, keperluan: string, total: number, keterangan: string];
async function deklarasi(s: Awaited<ReturnType<typeof st>>, n: number, dest: [string, string, string][], lines: Line[], files: { name: string; line: number }[], steps: string[]) {
  const attachments = [];
  for (const f of files) {
    const isPdf = f.name.endsWith(".pdf");
    const mime = isPdf ? "application/pdf" : "image/png";
    attachments.push({ ...f, mime, fileId: await localStore.putFile(f.name, mime, isPdf ? await receiptPdf(lines[f.line - 1][2]) : photo()) });
  }
  const { nrp, nama, divisi, department, keperluanDinas } = s.data;
  const r = await createDeklarasi(deklarasiInput.parse({
    stCode: s.code, nrp, nama, divisi, department, statusJob: "FIELD", beban: "PERUSAHAAN", sr: s.data.serialNumber ?? "", keperluan: keperluanDinas,
    destinations: dest.map(([nama, mulai, selesai]) => ({ nama, mulai, selesai })),
    lines: lines.map(([tanggal, lokasi, keperluan, total, keterangan]) => ({ tanggal, lokasi, keperluan, total, keterangan })),
    attachments, signature: signature(n),
  }));
  for (const step of steps) await approve(r.code, step);
  return r;
}

async function main() {
  if (process.env.GAS_URL) throw new Error("GAS_URL is set: dummy data is for the local store only.");
  const names = (await localStore.listRecords()).map((r) => r.data.nama);
  const hasBase = names.some((n) => n.startsWith("DUMMY") && !n.startsWith("DUMMY TUM"));
  const hasTum = names.some((n) => n.startsWith("DUMMY TUM"));
  if (hasBase && hasTum) throw new Error("Dummy data is already there.");
  // only fill empty slots: never replace a signature the admin uploaded
  const have = await getSigners();
  if (!have.spv.parafFileId) await updateSigner("spv", { paraf: adminSignature(6) });
  if (!have.head.signatureFileId) await updateSigner("head", { signature: adminSignature(7) });
  if (!have.checker.signatureFileId) await updateSigner("checker", { signature: adminSignature(8) });
  if (!have.spv.signatureFileId) await updateSigner("spv", { signature: adminSignature(9) });

  const made: [string, string][] = [];
  const add = (label: string, r: { code: string }) => made.push([label, r.code]);
  if (!hasBase) await baseCases(add);
  if (!hasTum) await tumCases(add);

  for (const [label, code] of made) {
    const r = (await localStore.getRecord(code))!;
    console.log(label.padEnd(30), code.padEnd(18), r.status.padEnd(11), r.data.nama);
  }
}

type Add = (label: string, r: { code: string }) => void;

/** TUM cases: one per situation the TUM form has to handle. */
async function tumCases(add: Add) {
  const p = (n: number, nama: string) => ({ ...person(n, `TUM ${nama}`), nrp: `99910000${n}` });
  const tum = (s: Awaited<ReturnType<typeof st>>, n: number, estimasi: object, ket?: string) => {
    const { estimasi: _e, ...fields } = s.data;
    void _e;
    return createTum(tumInput.parse({ ...fields, stCode: s.code, statusJobKeterangan: ket ?? fields.statusJobKeterangan, estimasi, signature: signature(n) }));
  };

  // T1: approved ST, no TUM yet -> try the TUM form with this code
  add("T1 ST disetujui, belum ada TUM", await approvedSt({ ...p(1, "ANDRE"), serialNumber: "PC2000-00789", daerahTujuan: "Muara Enim", tglBerangkat: "2026-12-14", tglKembali: "2026-12-28", estimasi: { hotel: 2100000, upd: 1960000, bbmCop: 900000 } }));

  // T2: approved ST + TUM waiting for the admin
  const t2 = await approvedSt({ ...p(2, "BRYAN"), daerahTujuan: "Muara Enim", tglBerangkat: "2026-11-02", tglKembali: "2026-11-30", estimasi: { hotel: 2500000, upd: 2000000 } });
  add("T2 ST disetujui", t2);
  add("T2 TUM menunggu paraf", await tum(t2, 12, { hotel: 1500000, upd: 1000000 }, "Pekerjaan diperpanjang 1 minggu, unit menunggu part"));

  // T3: approved ST + approved TUM -> TUM PDF downloadable; a Deklarasi on this ST shows ST + TUM as uang muka
  const t3 = await approvedSt({ ...p(3, "CITRA"), daerahTujuan: "Lahat", tglBerangkat: "2026-11-16", tglKembali: "2026-12-04", estimasi: { hotel: 1800000, upd: 1800000, sewaKendaraan: 800000 } });
  add("T3 ST disetujui", t3);
  const t3tum = await tum(t3, 13, { hotel: 1200000, bbmCop: 600000 }, "Tambahan hari kerja karena cuaca");
  for (const s of ["spv", "edy"]) await approve(t3tum.code, s);
  add("T3 TUM disetujui", t3tum);

  // T4: ST not approved yet -> the TUM form refuses it
  const t4 = await st({ ...p(4, "DONI"), daerahTujuan: "Prabumulih", tglBerangkat: "2026-12-21", tglKembali: "2026-12-27", estimasi: { hotel: 1200000, upd: 840000 } });
  await approve(t4.code, "spv");
  add("T4 ST belum disetujui", t4);

  // T5: approved ST whose Deklarasi is already in -> the TUM form refuses it
  const t5 = await approvedSt({ ...p(5, "EKA"), daerahTujuan: "Betung", tglBerangkat: "2026-11-23", tglKembali: "2026-11-26", estimasi: { hotel: 900000, upd: 480000 } });
  add("T5 ST disetujui", t5);
  add("T5 Deklarasi sudah dikirim", await deklarasi(t5, 15, [["Betung", "2026-11-23", "2026-11-26"]], [
    ["2026-11-23", "Betung", "Hotel", 900000, "Hotel 3 malam"], ["2026-11-23", "Betung", "UPD", 480000, "UPD 3 hari"],
  ], [{ name: "nota-hotel.png", line: 1 }], []));

  // T6: approved ST whose TUM was rejected -> a new TUM may be sent
  const t6 = await approvedSt({ ...p(6, "FAJAR"), daerahTujuan: "Sungai Baung", tglBerangkat: "2026-12-07", tglKembali: "2026-12-20", estimasi: { hotel: 2400000, upd: 1820000 } });
  add("T6 ST disetujui", t6);
  const t6tum = await tum(t6, 16, { lainLain: 2500000 }, "Biaya tak terduga");
  await reject(t6tum.code, "Rincian Lain-lain tidak jelas, mohon diajukan ulang dengan rincian yang benar");
  add("T6 TUM ditolak", t6tum);
}

async function baseCases(add: Add) {
  add("1  ST baru", await st({ ...person(1, "BUDI"), daerahTujuan: "Palembang", tglBerangkat: "2026-12-21", tglKembali: "2026-12-24", estimasi: { hotel: 900000 } }));

  const two = await st({
    ...person(2, "SARI"), golongan: "3B", jabatan: "Teknisi Senior", serialNumber: "EX1200-00123", daerahTujuan: "Sungai Baung", tglBerangkat: "2026-12-22", tglKembali: "2027-01-05",
    statusJobKeterangan: "Overhaul engine unit EX1200, penggantian hydraulic pump, dan pengecekan final drive bersama tim site sebelum unit dioperasikan kembali",
    estimasi: { tiketGad: 1500000, airportTax: 150000, taksi: 300000, hotel: 1500000, upd: 1000000, cutiPengganti: 500000 },
  });
  await approve(two.code, "spv");
  add("2  ST sudah diparaf", two);

  const three = await approvedSt({ ...person(3, "AGUS"), daerahTujuan: "Betung", tglBerangkat: "2026-11-30", tglKembali: "2026-12-08", estimasi: { hotel: 2400000, upd: 1600000, bbmCop: 1000000 } });
  add("3  ST disetujui", three);
  add("3  Deklarasi baru", await deklarasi(three, 3, [["Betung", "2026-11-30", "2026-12-08"]], [
    ["2026-11-30", "Palembang", "BBM", 350000, "BBM berangkat"], ["2026-11-30", "Betung", "E-Toll", 85000, "Tol Palembang - Betung"],
    ["2026-12-01", "Betung", "Hotel", 600000, "Hotel 2 malam"], ["2026-12-03", "Betung", "Hotel", 600000, "Hotel 2 malam"],
    ["2026-12-05", "Betung", "Hotel", 900000, "Hotel 3 malam"], ["2026-12-05", "Betung", "UPD", 1440000, "UPD 9 hari"],
    ["2026-12-06", "Betung", "Consumable", 75000, "Majun dan sarung tangan"], ["2026-12-08", "Betung", "BBM", 350000, "BBM pulang"], ["2026-12-08", "Betung", "E-Toll", 85000, "Tol Betung - Palembang"],
  ], [{ name: "nota-bbm.png", line: 1 }, { name: "nota-hotel.png", line: 3 }], []));

  const four = await approvedSt({ ...person(4, "DEWI"), serialNumber: "HD785-00456", daerahTujuan: "Musi Banyuasin", tglBerangkat: "2026-11-09", tglKembali: "2026-11-27", estimasi: { hotel: 1500000, upd: 2500000, sewaKendaraan: 1000000 } });
  add("4  ST disetujui", four);
  add("4  Deklarasi, menunggu Edy", await deklarasi(four, 4, [["Sungai Baung", "2026-11-09", "2026-11-15"], ["Musi Banyuasin", "2026-11-16", "2026-11-22"], ["Betung", "2026-11-23", "2026-11-27"]], [
    ["2026-11-09", "Palembang", "Transport", 650000, "Sewa mobil dari Palembang menuju Sungai Baung karena kendaraan operasional sedang dipakai tim lain"],
    ["2026-11-09", "Sungai Baung", "UPD", 1120000, "UPD 7 hari (09 Nov - 15 Nov 2026)"], ["2026-11-10", "Sungai Baung", "Hotel", 900000, "Hotel 3 malam"],
    ["2026-11-13", "Sungai Baung", "Hotel", 900000, "Hotel 3 malam"], ["2026-11-16", "Musi Banyuasin", "Transport", 400000, "Speed boat pulang pergi, jalan darat terputus karena banjir di sekitar jembatan"],
    ["2026-11-16", "Musi Banyuasin", "UPD", 1120000, "UPD 7 hari (16 Nov - 22 Nov 2026)"], ["2026-11-17", "Musi Banyuasin", "Hotel", 750000, "Hotel 3 malam"],
    ["2026-11-19", "Musi Banyuasin", "Consumable", 165000, "Majun, grease, dan contact cleaner"], ["2026-11-20", "Musi Banyuasin", "Lainnya", 120000, "Kirim tool dari Palembang"],
    ["2026-11-23", "Betung", "UPD", 800000, "UPD 5 hari (23 Nov - 27 Nov 2026)"], ["2026-11-24", "Betung", "Hotel", 600000, "Hotel 2 malam"],
    ["2026-11-26", "Betung", "BBM", 300000, "BBM"], ["2026-11-27", "Palembang", "E-Toll", 95000, "Parkir dan tol pulang"],
  ], [{ name: "nota-sewa.png", line: 1 }, { name: "nota-hotel.png", line: 3 }, { name: "tiket-speed.png", line: 5 }, { name: "resi-kirim-tool.pdf", line: 9 }], ["maulyna", "andi"]));

  const five = await st({ ...person(5, "JOKO"), daerahTujuan: "Sungai Baung", tglBerangkat: "2026-12-18", tglKembali: "2026-12-30", estimasi: { upd: 1800000, lainLain: 500000 } });
  await reject(five.code, "Tanggal kembali tidak sesuai jadwal kapal, mohon diperbaiki");
  add("5a ST ditolak", five);

  const done = await approvedSt({ ...person(6, "RINA"), daerahTujuan: "Betung", tglBerangkat: "2026-11-02", tglKembali: "2026-11-05", estimasi: { hotel: 900000, upd: 600000 } });
  add("5b ST disetujui", done);
  add("5b Deklarasi selesai", await deklarasi(done, 6, [["Betung", "2026-11-02", "2026-11-05"]], [
    ["2026-11-02", "Betung", "Hotel", 900000, "Hotel 3 malam"], ["2026-11-02", "Betung", "UPD", 600000, "UPD 4 hari"],
  ], [{ name: "nota-hotel.png", line: 1 }], ["maulyna", "andi", "edy"]));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
