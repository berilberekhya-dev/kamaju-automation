import { PDFDocument, PDFFont, PDFImage, PDFPage } from "pdf-lib";
import template from "./templates/deklarasi.json";
import { Sheet, Template, embedFonts, drawBox, drawBracketPair, drawLineS, drawTextS, Layout, safeText } from "./grid";
import { EMU, loadLogo, embedImage, drawImageIn } from "./common";
import { DEFAULT_SIGNERS, DeklarasiData } from "../types";
import { fmtDmy, fmtLong, fmtShort, fmtNumber, daysBetween } from "../format";

export type DeklarasiSignatures = {
  pelaksana?: Uint8Array;
  maulyna?: Uint8Array;
  andi?: Uint8Array;
  edy?: Uint8Array;
};
export interface AttachmentFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
  caption?: string;
}

const A4: [number, number] = [595.28, 841.89];
const BASE_ROWS = 9; // expense lines in the original form
const FIRST_LINE_ROW = 17;
const LAST_LINE_ROW = FIRST_LINE_ROW + BASE_ROWS - 1; // 25

export function totalPengeluaran(d: Pick<DeklarasiData, "lines">): number {
  return d.lines.reduce((a, l) => a + (l.total || 0), 0);
}

function countLines(font: PDFFont, text: string, size: number, width: number): number {
  const t = safeText(font, text);
  let n = 0;
  for (const para of t.split("\n")) {
    let cur = "";
    n += 1;
    for (const w of para.split(" ")) {
      const test = cur ? cur + " " + w : w;
      if (font.widthOfTextAtSize(test, size) <= width || !cur) cur = test;
      else {
        n += 1;
        cur = w;
      }
    }
  }
  return n;
}

export async function renderDeklarasiPdf(
  data: DeklarasiData,
  sig: DeklarasiSignatures,
  opts: {
    tanggalSurat: string;
    attachments?: AttachmentFile[];
    /** Names printed under the approvers' signatures (Pemeriksa 1, Pemeriksa 2, Menyetujui). */
    names?: { maulyna?: string; andi?: string; edy?: string };
  },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Deklarasi - ${data.nama}`);
  doc.setProducer("Kamaju Deklarasi");
  const fonts = await embedFonts(doc);
  const tpl = structuredClone(template) as unknown as Template;
  // the workbook has a right border on Q32:Q35 that cuts through the "Jumlah Uang Muka ..." labels; drop it
  for (const a of ["Q32", "Q33", "Q35"]) delete tpl.cells[a]?.b?.r;
  const sh = new Sheet(tpl);
  const d = data;

  // ---- more than 9 expense lines: insert extra rows below the 9th, cloned from a middle row
  const extra = Math.max(0, d.lines.length - BASE_ROWS);
  if (extra) sh.insertRows(LAST_LINE_ROW, extra, LAST_LINE_ROW - 1);
  const nLines = Math.max(d.lines.length, BASE_ROWS);

  // ---- header
  sh.setO("E4", d.nrp);
  sh.setO("E5", d.nama.toUpperCase());
  sh.setO("E6", d.stCode);
  sh.setO("P4", d.divisi.toUpperCase());
  sh.setO("P5", d.department.toUpperCase());
  sh.setO("P6", d.statusJob.toUpperCase());
  if (d.beban) sh.setO("AC4", d.beban.toUpperCase());
  if (d.sr) sh.setO("AC5", d.sr.toUpperCase());

  const slots: [string, string, string, string, string][] = [
    ["C9", "D9", "D10", "D11", "1"],
    ["J9", "K9", "K10", "K11", "2"],
    ["P9", "Q9", "Q10", "Q11", "3"],
    ["W9", "X9", "X10", "X11", "4"],
  ];
  slots.forEach(([num, nm, a, b, label], i) => {
    const dest = d.destinations[i];
    if (!dest) return;
    sh.setO(num, label, { align: "center", bold: true, size: 12, valign: "center" });
    sh.setO(nm, dest.nama.toUpperCase());
    sh.setO(a, fmtShort(dest.mulai), { align: "left" });
    sh.setO(b, fmtShort(dest.selesai), { align: "left" });
  });
  sh.setO("B13", `Keperluan : ${d.keperluan.toUpperCase()}`);

  // ---- expense lines
  const colsW = (c1: number, c2: number) => sh.cols.slice(c1 - 1, c2).reduce((a, b) => a + b, 0) - 5;
  for (let i = 0; i < nLines; i++) {
    const r = FIRST_LINE_ROW + i; // already contiguous after the inserted rows
    const l = d.lines[i];
    sh.setRC(r, 2, String(i + 1), { align: "center", valign: "center", size: 12 });
    if (!l) continue;
    sh.setRC(r, 3, fmtLong(l.tanggal), { align: "center", valign: "center" });
    sh.setRC(r, 6, l.lokasi.toUpperCase(), { align: "center", valign: "center" });
    sh.setRC(r, 9, l.keperluan.toUpperCase(), { align: "left", valign: "center" });
    sh.setRC(r, 16, fmtNumber(l.total), { accounting: true, bold: false });
    const ket = (l.keterangan ?? "").toUpperCase();
    sh.setRC(r, 20, ket, { align: "left", valign: "center" });
    // grow the row when the text needs more than one line
    const need = Math.max(
      countLines(fonts.sans, ket, 12, colsW(20, 32) - 8),
      countLines(fonts.sans, l.keperluan.toUpperCase(), 12, colsW(9, 15)),
      countLines(fonts.sans, l.lokasi.toUpperCase(), 12, colsW(6, 8)),
    );
    if (need > 1) {
      sh.setRC(r, 20, ket, { align: "left", valign: "center", wrap: true });
      sh.setRC(r, 9, l.keperluan.toUpperCase(), { align: "left", valign: "center", wrap: true });
      sh.setRC(r, 6, l.lokasi.toUpperCase(), { align: "center", valign: "center", wrap: true });
      sh.setRowHeight(r, Math.max(sh.rows[r - 1], need * 14.2 + 2));
    }
  }

  // ---- Note block (first destination), totals
  const first = d.destinations[0];
  if (first) {
    sh.setO("X26", first.nama.toUpperCase(), { bold: true });
    sh.setO("X27", `${daysBetween(first.mulai, first.selesai) + 1} HARI`, { align: "left" });
    sh.setO("X28", fmtShort(first.mulai), { align: "left" });
    sh.setO("X29", fmtShort(first.selesai), { align: "left" });
  }
  const total = totalPengeluaran(d);
  sh.setO("P30", fmtNumber(total), { accounting: true, bold: true });
  // P31 (total diluar tiket by GAD) stays empty, as in the original
  sh.setO("AB32", fmtNumber(d.uangMuka), { accounting: true, bold: true });
  sh.setO("AB33", fmtNumber(total), { accounting: true, bold: true });
  if (total > d.uangMuka) sh.setO("AB34", fmtNumber(total - d.uangMuka), { accounting: true, bold: true });
  else if (total < d.uangMuka) sh.setO("AB35", fmtNumber(d.uangMuka - total), { accounting: true, bold: true });
  sh.setO("AA36", `${d.tempat} , ${fmtDmy(opts.tanggalSurat)}`);
  // approvers' names (the workbook has them typed in; they follow the admin's settings)
  const nm = opts.names ?? {};
  sh.setO("C35", (nm.maulyna || DEFAULT_SIGNERS.checker.name).toUpperCase());
  sh.setO("J35", (nm.andi || DEFAULT_SIGNERS.spv.name).toUpperCase());
  sh.setO("M41", (nm.edy || DEFAULT_SIGNERS.head.name).toUpperCase());

  // ---- page + layout
  const page = doc.addPage(A4);
  const margin = 15;
  const scale = Math.min((A4[0] - margin * 2) / sh.width, (A4[1] - margin * 2) / sh.height);
  const usedH = sh.height * scale;
  const lay: Layout = { ox: margin, oy: A4[1] - (A4[1] - usedH) / 2 + 0 - 0, scale };
  lay.oy = A4[1] - Math.max(margin, (A4[1] - usedH) / 2);
  sh.render(page, fonts, lay);

  // ---- shapes of the original drawing
  const px = (col0: number, off: number) => sh.colX(col0 + 1) + off / EMU;
  const py = (row0: number, off: number) => sh.rowY(sh.mapRow(row0 + 1)) + off / EMU;

  const lw = px(7, 0) - px(1, 47625);
  await drawStretched(doc, page, lay, loadLogo(), px(1, 47625), py(0, 285114), lw, py(1, 504824) - py(0, 285114));
  // title (WordArt)
  const tt = { x: px(7, 323850), w: px(25, 152400) - px(7, 323850) };
  drawTextS(page, lay, fonts.sansBold, "PT KANITRA MITRA JAYAUTAMA", tt.x, py(1, 66675), tt.w, py(1, 372745) - py(1, 66675), 36, "center");
  // level box + number box
  const lv = { x: px(29, 0), y: py(0, 76200), w: px(31, 361950) - px(29, 0), h: py(1, 0) - py(0, 76200) };
  drawBox(page, lay, lv.x, lv.y, lv.w, lv.h, 1.5);
  drawTextS(page, lay, fonts.serifItalic, "DOKUMEN", lv.x, lv.y + lv.h / 2 - 11, lv.w, 11, 10, "center");
  drawTextS(page, lay, fonts.serifItalic, "LEVEL IV", lv.x, lv.y + lv.h / 2, lv.w, 11, 10, "center");
  const nb = { x: px(26, 28575), y: py(1, 210185), w: px(31, 476250) - px(26, 28575), h: py(1, 788670) - py(1, 210185) };
  drawBox(page, lay, nb.x, nb.y, nb.w, nb.h, 1.5);
  drawTextS(page, lay, fonts.serif, "Nomor Dokumen : Form - 052 -001", nb.x + 3, nb.y + 4, nb.w - 6, 12, 10);
  drawTextS(page, lay, fonts.serif, "Revisi : 00", nb.x + 3, nb.y + 4 + 12, nb.w - 6, 12, 10);
  drawTextS(page, lay, fonts.serif, "Hal :   /", nb.x + 3, nb.y + 4 + 24, nb.w - 6, 12, 10);

  // brackets around the names (Maulyna, Mengetahui, Pelaksana, Edy, Andi)
  const br = (c1: number, o1: number, r1: number, ro1: number, c2: number, o2: number, ro2: number) =>
    drawBracketPair(page, lay, px(c1, o1), py(r1, ro1), px(c2, o2) - px(c1, o1), py(r1, ro2) - py(r1, ro1));
  br(2, 28575, 34, 0, 7, 0, 142875);
  br(1, 104775, 40, 0, 7, 0, 152400);
  const sub = { x: px(25, 154782), y: py(39, 202407), w: px(31, 416720) - px(25, 154782), h: py(40, 178595) - py(39, 202407) };
  drawBracketPair(page, lay, sub.x, sub.y, sub.w, sub.h);
  // submitter's name: centred between the brackets, same size as the other names (shrinks only if too long)
  drawTextS(page, lay, fonts.sans, d.nama.toUpperCase(), sub.x + 6, sub.y, sub.w - 12, sub.h, 12, "center");
  drawBracketPair(page, lay, px(11, 1171575), py(39, 204788), px(17, 266700) - px(11, 1171575), py(40, 157163) - py(39, 204788));
  br(10, 28575, 34, 9525, 12, 180975, 123825);
  // underline of the date line
  drawLineS(page, lay, px(26, 180975), py(36, 0), px(32, 0), py(36, 0));
  drawTextS(page, lay, fonts.sansItalic, "Pelaksana Tugas,", px(26, 152400), py(36, 114300), 1219116 / EMU, 264560 / EMU, 11);

  // ---- digital signatures (each sits above the printed name)
  const above = async (bytes: Uint8Array | undefined, x: number, w: number, y1: number, y2: number) => {
    if (bytes) await drawImageIn(doc, page, lay, bytes, x, y1, w, y2 - y1);
  };
  // Pemeriksa: rows 33-34, above the names in row 35
  const maulX = sh.colX(3), maulW = sh.colX(8) - sh.colX(3);
  const andX = sh.colX(10), andW = sh.colX(15) - sh.colX(10);
  const r35 = sh.mapRow(35);
  await above(sig.maulyna, maulX, maulW, sh.rowY(sh.mapRow(33)) - 3, sh.rowY(r35) + 2);
  await above(sig.andi, andX, andW, sh.rowY(sh.mapRow(33)) - 3, sh.rowY(r35) + 2);
  // Menyetujui (Edy): rows 39-40
  const edyX = px(11, 1171575) - 8;
  await above(sig.edy, edyX, px(17, 266700) - edyX + 8, sh.rowY(sh.mapRow(38)) + 8, sh.rowY(sh.mapRow(41)) + 3);
  // Pelaksana Tugas (submitter)
  await above(sig.pelaksana, sh.colX(27), sh.colX(33) - sh.colX(27), sh.rowY(sh.mapRow(37)) + 14, sh.rowY(sh.mapRow(41)) + 2);

  // ---- attachments (bills, proofs) go after the form. PDFs keep their own pages; photos share
  //      pages when they stay readable (see receiptPages)
  await appendAttachments(doc, fonts.sans, opts.attachments ?? []);
  return doc.save();
}

async function drawStretched(
  doc: PDFDocument, page: import("pdf-lib").PDFPage, lay: Layout, bytes: Uint8Array,
  x: number, y: number, w: number, h: number,
) {
  const img = await embedImage(doc, bytes);
  page.drawImage(img, { x: lay.ox + x * lay.scale, y: lay.oy - (y + h) * lay.scale, width: w * lay.scale, height: h * lay.scale });
}

// ---- receipts after the form -----------------------------------------------------------------
const PAGE_M = 28; // page margin
const GAP = 12; // between slots
const CAP = 12; // caption line above each photo
const AREA_W = A4[0] - PAGE_M * 2;
const AREA_H = A4[1] - PAGE_M * 2;
const HALF = { w: AREA_W, h: (AREA_H - GAP) / 2 - CAP };
const QUARTER = { w: (AREA_W - GAP) / 2, h: (AREA_H - GAP) / 2 - CAP };
const FULL = { w: AREA_W, h: AREA_H - CAP };
/** Natural print size of a photo: 96 dpi (0.75 pt per pixel), like an image at 100% on screen. */
const PT_PER_PX = 0.75;

export type ReceiptSize = "full" | "half" | "quarter";
const fitK = (slot: { w: number; h: number }, w: number, h: number) => Math.min(slot.w / w, slot.h / h);
/** Scale a photo gets when it has a page to itself: its natural size, shrunk only if it is
 *  bigger than the page. Never enlarged. */
const aloneK = (w: number, h: number) => Math.min(fitK(FULL, w, h), PT_PER_PX);
/** Receipts are never made smaller to share a page: a photo goes 4 or 2 to a page only when
 *  it fits there at the very size it would have on a page of its own. */
export function receiptSize(pxW: number, pxH: number): ReceiptSize {
  const k = aloneK(pxW, pxH) - 1e-9;
  if (fitK(QUARTER, pxW, pxH) >= k) return "quarter";
  if (fitK(HALF, pxW, pxH) >= k) return "half";
  return "full";
}

type Slot = { x: number; y: number; w: number; h: number }; // y from the top, in points
async function appendAttachments(doc: PDFDocument, font: PDFFont, atts: AttachmentFile[]) {
  // Lay photos out in order. A page has two rows; a row holds one half-size photo or two
  // quarter-size ones. A full-size photo or a PDF starts a new page.
  let page: PDFPage | null = null;
  let row = 2; // rows used on the current page
  let col = 2; // quarter photos in the current row
  const newPage = () => { page = doc.addPage(A4); row = 0; col = 2; };
  const rowTop = (r: number) => PAGE_M + r * ((AREA_H + GAP) / 2);

  for (const [i, att] of atts.entries()) {
    const caption = safeText(font, `Lampiran ${i + 1}${att.caption ? " - " + att.caption : ""}`);
    if (att.mime === "application/pdf") {
      const src = await PDFDocument.load(att.bytes, { ignoreEncryption: true });
      const pages = await doc.copyPages(src, src.getPageIndices());
      pages.forEach((p, k) => {
        doc.addPage(p);
        if (k === 0) p.drawText(caption, { x: 20, y: p.getHeight() - 14, size: 8, font });
      });
      row = 2; col = 2; // next photo starts a fresh page
      continue;
    }
    const img = await embedImage(doc, att.bytes);
    const size = receiptSize(img.width, img.height);
    let slot: Slot;
    if (size === "full") {
      newPage();
      slot = { x: PAGE_M, y: PAGE_M, w: FULL.w, h: FULL.h + CAP };
      row = 2;
    } else if (size === "half") {
      if (row >= 2) newPage();
      slot = { x: PAGE_M, y: rowTop(row), w: HALF.w, h: HALF.h + CAP };
      row += 1; col = 2;
    } else {
      if (col >= 2) {
        if (row >= 2) newPage();
        row += 1; col = 0;
      }
      slot = { x: PAGE_M + col * (QUARTER.w + GAP), y: rowTop(row - 1), w: QUARTER.w, h: QUARTER.h + CAP };
      col += 1;
    }
    drawReceipt(page!, font, img, caption, slot);
  }
}

function drawReceipt(page: PDFPage, font: PDFFont, img: PDFImage, caption: string, s: Slot) {
  let size = 8;
  while (size > 6 && font.widthOfTextAtSize(caption, size) > s.w) size -= 0.5;
  let text = caption;
  while (text.length > 4 && font.widthOfTextAtSize(text, size) > s.w) text = text.slice(0, -2);
  if (text !== caption) text = text.slice(0, -1) + "…";
  page.drawText(safeText(font, text), { x: s.x, y: A4[1] - s.y - size, size, font });
  const boxH = s.h - CAP;
  const k = Math.min(aloneK(img.width, img.height), fitK({ w: s.w, h: boxH }, img.width, img.height));
  const w = img.width * k, h = img.height * k;
  page.drawImage(img, { x: s.x + (s.w - w) / 2, y: A4[1] - (s.y + CAP) - h, width: w, height: h });
}
export { drawBox };
