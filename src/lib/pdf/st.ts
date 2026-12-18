import { PDFDocument, rgb } from "pdf-lib";
import template from "./templates/st.json";
import {
  Sheet, Template, embedFonts, drawBox, drawTextS, Layout,
} from "./grid";
import { EMU, SigImages, loadLogo, embedImage, drawImageIn } from "./common";
import { DEFAULT_SIGNERS, ESTIMASI_ITEMS, StData } from "../types";
import { fmtShort, fmtNumber, jumlahHari } from "../format";

export type StSignatures = {
  pelaksana?: Uint8Array;
  /** Andi Wijaya's paraf (SPV), stuck to the right of the Pemberi Tugas box. */
  paraf?: Uint8Array;
  edy?: Uint8Array;
};

const A4_LANDSCAPE: [number, number] = [841.89, 595.28];
/** Where the SPV paraf goes: "inside" = right-hand side of the Pemberi Tugas box,
 *  "outside" = just beyond the right edge of that box (room is reserved on the page). */
const PARAF_PLACEMENT = "inside" as "inside" | "outside";
const PARAF_ROOM = PARAF_PLACEMENT === "outside" ? 54 : 0;

const RP = ": Rp.";

export function totalEstimasi(d: Pick<StData, "estimasi">): number {
  return Object.values(d.estimasi).reduce<number>((a, b) => a + (b ?? 0), 0);
}

export interface StPdfOptions {
  /** Set for a TUM (Tambahan Uang Muka): the code of the ST it adds to. Drawn as the workbook's
   *  "Form ST (3)": the ST sheet titled "(TUM)" with "TAMBAHAN UANG MUKA" beside Status Job. */
  tumOf?: string;
  /** Name printed under the Pemberi Tugas box (the Dept Head who signs / will sign). */
  pemberiTugas?: string;
}

export async function renderStPdf(data: StData, sig: StSignatures = {}, opts: StPdfOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const tum = !!opts.tumOf;
  doc.setTitle(`${tum ? "Form Permintaan Tambahan Uang Muka" : "Form Permintaan Surat Tugas"} - ${data.nama}`);
  doc.setProducer("Kamaju ST");
  const page = doc.addPage(A4_LANDSCAPE);
  const fonts = await embedFonts(doc);
  const sh = new Sheet(template as unknown as Template);

  // ---- layout: fit the sheet (A..K) to the page, keeping a little room on the right for the paraf
  const margin = 28;
  const availW = A4_LANDSCAPE[0] - margin * 2 - PARAF_ROOM;
  const availH = A4_LANDSCAPE[1] - margin * 2;
  const scale = Math.min(availW / sh.width, availH / (sh.rowY(21) + 8), 1);
  const lay: Layout = { ox: margin, oy: A4_LANDSCAPE[1] - margin - 8, scale };

  // ---- data cells
  const d = data;
  if (tum) {
    sh.set("B5", "FORM PERMINTAAN SURAT TUGAS (TUM)");
  }
  sh.set("B8", d.nrp);
  sh.set("C8", d.nama.toUpperCase());
  sh.set("E8", (d.golongan ?? "").toUpperCase());
  sh.set("F8", d.jabatan.toUpperCase());
  sh.set("G8", d.divisi.toUpperCase());
  sh.set("H8", d.department.toUpperCase());
  sh.set("B10", d.perusahaanTujuan.toUpperCase());
  sh.set("D10", d.keperluanDinas.toUpperCase());
  sh.set("I10", (d.serialNumber ?? "").toUpperCase());
  sh.set("B12", d.daerahTujuan.toUpperCase());
  sh.set("E12", fmtShort(d.tglBerangkat));
  sh.set("H12", fmtShort(d.tglKembali));
  sh.set("J12", `${jumlahHari(d.tglBerangkat, d.tglKembali)} HARI`);
  sh.set("B14", "FIELD", { align: "center", valign: "center" });
  const inRows13to14 = (m: number[]) => m[1] >= 13 && m[3] <= 14;
  if (tum) {
    // Form ST (3): D13:G14 is one box reading TAMBAHAN UANG MUKA; the free text goes in H13:J14
    sh.merges = sh.merges.filter((m) => !(inRows13to14(m) && m[0] >= 4 && m[2] <= 7));
    sh.merges.push([4, 13, 7, 14]);
    sh.set("D13", "TAMBAHAN UANG MUKA", { align: "center", valign: "center", bold: true });
    if (d.statusJobKeterangan?.trim()) {
      sh.merges = sh.merges.filter((m) => !(inRows13to14(m) && m[0] >= 8 && m[2] <= 10));
      sh.merges.push([8, 13, 10, 14]);
      sh.set("H13", d.statusJobKeterangan.trim(), { align: "left", valign: "center", wrap: true, bold: false });
    }
  } else if (d.statusJobKeterangan?.trim()) {
    // The empty space right of STATUS JOB PEKERJAAN is one free text box.
    sh.merges = sh.merges.filter((m) => !(m[1] >= 13 && m[3] <= 14 && m[0] >= 4 && m[2] <= 10 && m[0] > 3));
    sh.merges.push([4, 13, 10, 14]);
    sh.set("D13", d.statusJobKeterangan.trim(), { align: "left", valign: "center", wrap: true, bold: false });
  }

  // ---- Rincian estimasi perjalanan dinas (rows 16..27); only ticked items carry an amount
  ESTIMASI_ITEMS.forEach((it, i) => {
    const amount = d.estimasi[it.key];
    if (amount !== undefined && amount !== null) {
      sh.set(`D${16 + i}`, fmtNumber(amount), { accounting: true, currency: RP });
    } else sh.set(`D${16 + i}`, RP);
    // The workbook has no line left of the amount on rows 23..27; give every row the same one.
    const cell = sh.cells.get(`${16 + i},4`);
    if (cell) cell.b = { ...cell.b, l: ["thin", "#000000"] };
  });
  sh.set("D28", fmtNumber(totalEstimasi(d)), { accounting: true, currency: RP });
  sh.set("D31", RP);
  // D29/D30 (Total Estimasi diluar Tiket by GAD) and D31 (Uang Muka Yang Diizinkan) stay empty.

  sh.render(page, fonts, lay);

  // ---- shapes of the original drawing -------------------------------------------------
  const px = (col0: number, off: number) => sh.colX(col0 + 1) + off / EMU;
  const py = (row0: number, off: number) => sh.rowY(row0 + 1) + off / EMU;

  // Logo (Picture 40): stretched into its original frame
  await drawImageStretch(doc, page, lay, loadLogo(), px(1, 0), py(1, 0), 1590675 / EMU, 552450 / EMU);

  // "DOKUMEN LEVEL IV" box and document-number box (Text Box 1 x2)
  const lvl = { x: px(8, 1130300), y: py(0, 88900), w: px(9, 1028700) - px(8, 1130300), h: py(4, 165100) - py(0, 88900) };
  drawBox(page, lay, lvl.x, lvl.y, lvl.w, lvl.h, 1.75);
  const a1 = lvl.y + lvl.h / 2;
  drawTextS(page, lay, fonts.serifItalic, "DOKUMEN LEVEL", lvl.x, a1 - 13, lvl.w, 12, 10, "center");
  drawTextS(page, lay, fonts.serifItalic, "IV", lvl.x, a1 - 1, lvl.w, 12, 10, "center");
  const nb = { x: px(6, 863600), y: py(0, 114300), w: px(8, 1041401) - px(6, 863600), h: py(4, 177800) - py(0, 114300) };
  drawBox(page, lay, nb.x, nb.y, nb.w, nb.h, 1.75);
  drawTextS(page, lay, fonts.serif, "Nomor Dokumen : Form - 052 -002", nb.x + 3, nb.y + nb.h / 2 - 26, nb.w - 6, 14, 12, "left");
  drawTextS(page, lay, fonts.serif, "Revisi : 00", nb.x + 3, nb.y + nb.h / 2 - 13, nb.w - 6, 14, 12, "left");
  drawTextS(page, lay, fonts.serif, "Hal :   /", nb.x + 3, nb.y + nb.h / 2, nb.w - 6, 14, 12, "left");

  // Names under the signature areas (TextBox 5 / TextBox 6)
  const n1 = { x: px(4, 970312), y: py(18, 36741), w: 1730858 / EMU, h: 264560 / EMU };
  const n2 = { x: px(8, 117021), y: py(18, 36741), w: 1063368 / EMU, h: 264560 / EMU };
  drawTextS(page, lay, fonts.sans, `(${d.nama.toUpperCase()})`, n1.x, n1.y, n1.w, n1.h, 11, "center");
  drawTextS(page, lay, fonts.sans, `(${(opts.pemberiTugas || DEFAULT_SIGNERS.head.name).toUpperCase()})`, n2.x, n2.y, n2.w, n2.h, 11, "center");

  // ---- digital signatures --------------------------------------------------------------
  const sigTop = sh.rowY(16) + 2; // below the "TTD" caption
  const sigH = n1.y - sigTop - 1;
  if (sig.pelaksana) {
    const r = sh.rect(15, 5, 20, 7);
    await drawImageIn(doc, page, lay, sig.pelaksana, r.x + 60, sigTop, r.w - 120, sigH);
  }
  if (sig.edy) {
    const r = sh.rect(15, 8, 20, 10);
    await drawImageIn(doc, page, lay, sig.edy, r.x + 59, sigTop, 170, sigH);
  }
  if (sig.paraf) {
    // SPV paraf: to the right of the Pemberi Tugas box, level with the signature space
    const r = sh.rect(15, 8, 20, 10);
    const x = PARAF_PLACEMENT === "inside" ? r.x + r.w - 58 : r.x + r.w + 4;
    await drawImageIn(doc, page, lay, sig.paraf, x, sigTop + 4, 52, sigH - 4);
  }
  void rgb;
  return doc.save();
}

async function drawImageStretch(
  doc: PDFDocument, page: import("pdf-lib").PDFPage, lay: Layout, bytes: Uint8Array,
  x: number, y: number, w: number, h: number,
) {
  const img = await embedImage(doc, bytes);
  page.drawImage(img, { x: lay.ox + x * lay.scale, y: lay.oy - (y + h) * lay.scale, width: w * lay.scale, height: h * lay.scale });
}
export type { SigImages };
