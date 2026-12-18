import {
  PDFDocument,
  PDFFont,
  PDFPage,
  StandardFonts,
  rgb,
  degrees,
  type Color,
} from "pdf-lib";

/* A tiny spreadsheet-grid renderer. The templates (templates/*.json) are extracted
 * from the original Excel workbook, so the printed forms keep the exact column
 * widths, row heights, merges, borders, fills and static text of the originals. */

export type Side = [string, string]; // [style, color]
export interface TCell {
  v?: string;
  b?: { l?: Side; r?: Side; t?: Side; b?: Side };
  fill?: string;
  f: [string, number, number, number, number]; // name,size,bold,italic,underline
  a: [string | null, string | null, number, number]; // h,v,wrap,indent
}
export interface Template {
  key: string;
  cols: number[]; // points
  rows: number[]; // points
  merges: number[][]; // minc,minr,maxc,maxr (1-based)
  cells: Record<string, TCell>;
}
export interface Fonts {
  sans: PDFFont;
  sansBold: PDFFont;
  sansItalic: PDFFont;
  sansBoldItalic: PDFFont;
  serif: PDFFont;
  serifItalic: PDFFont;
}
export interface SetOpts {
  align?: "left" | "center" | "right";
  valign?: "top" | "center" | "bottom";
  size?: number;
  bold?: boolean;
  italic?: boolean;
  wrap?: boolean;
  color?: string;
  /** For amounts: draw "Rp" at the left edge and the number at the right edge. */
  accounting?: boolean;
  /** Replaces the "Rp" that `accounting` draws. */
  currency?: string;
}
interface Item extends SetOpts {
  text: string;
}

export function colName(c: number): string {
  let s = "";
  while (c > 0) {
    const m = (c - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s;
}
export function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
export function parseAddr(a: string): [number, number] {
  const m = /^([A-Z]+)(\d+)$/.exec(a);
  if (!m) throw new Error("bad address " + a);
  return [Number(m[2]), colIndex(m[1])]; // row, col
}

const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function safeText(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text.replace(/\r/g, "")) {
    const code = ch.codePointAt(0)!;
    if (ch === "\n" || (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || WIN_ANSI_EXTRA.includes(ch)) {
      out += ch;
    } else if (ch === "\t") out += " ";
    else out += "?";
  }
  try {
    font.encodeText(out.replace(/\n/g, " "));
    return out;
  } catch {
    return out.replace(/[^\x20-\x7E\n]/g, "?");
  }
}

export async function embedFonts(doc: PDFDocument): Promise<Fonts> {
  return {
    sans: await doc.embedFont(StandardFonts.Helvetica),
    sansBold: await doc.embedFont(StandardFonts.HelveticaBold),
    sansItalic: await doc.embedFont(StandardFonts.HelveticaOblique),
    sansBoldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    serifItalic: await doc.embedFont(StandardFonts.TimesRomanItalic),
  };
}

function hex(c: string | undefined, fallback = "#000000"): Color {
  const h = (c ?? fallback).replace("#", "");
  return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
}

const BORDER_W: Record<string, number> = {
  hair: 0.25,
  thin: 0.6,
  dotted: 0.6,
  dashed: 0.6,
  mediumDashed: 1.2,
  medium: 1.5,
  thick: 2.25,
  double: 0.6,
};

export interface Layout {
  /** Page-space origin (top-left of the sheet) and scale (page pt per sheet pt). */
  ox: number;
  oy: number;
  scale: number;
}

export class Sheet {
  cols: number[];
  rows: number[];
  merges: number[][];
  cells = new Map<string, TCell>(); // "r,c"
  items = new Map<string, Item>(); // "r,c"
  /** Original row (1-based) -> current row, after insertRows. */
  private shifts: { after: number; count: number }[] = [];

  constructor(t: Template) {
    this.cols = [...t.cols];
    this.rows = [...t.rows];
    this.merges = t.merges.map((m) => [...m]);
    for (const [addr, c] of Object.entries(t.cells)) {
      const [r, col] = parseAddr(addr);
      this.cells.set(`${r},${col}`, structuredClone(c));
    }
  }

  get width() {
    return this.cols.reduce((a, b) => a + b, 0);
  }
  get height() {
    return this.rows.reduce((a, b) => a + b, 0);
  }
  /** Map a row number of the original template to the current sheet. */
  mapRow(orig: number): number {
    let r = orig;
    for (const s of this.shifts) if (orig > s.after) r += s.count;
    return r;
  }
  colX(c: number): number {
    let x = 0;
    for (let i = 0; i < c - 1; i++) x += this.cols[i];
    return x;
  }
  rowY(r: number): number {
    let y = 0;
    for (let i = 0; i < r - 1; i++) y += this.rows[i];
    return y;
  }
  /** Rectangle (sheet points) covering rows r1..r2, cols c1..c2 inclusive. */
  rect(r1: number, c1: number, r2 = r1, c2 = c1) {
    const x = this.colX(c1);
    const y = this.rowY(r1);
    return { x, y, w: this.colX(c2 + 1) - x, h: this.rowY(r2 + 1) - y };
  }

  /** Insert `count` copies of row `cloneRow` below row `after`. */
  insertRows(after: number, count: number, cloneRow: number) {
    if (count <= 0) return;
    // shift cells
    const next = new Map<string, TCell>();
    for (const [k, v] of this.cells) {
      const [r, c] = k.split(",").map(Number);
      next.set(`${r > after ? r + count : r},${c}`, v);
    }
    for (let i = 1; i <= count; i++) {
      for (let c = 1; c <= this.cols.length; c++) {
        const src = this.cells.get(`${cloneRow},${c}`);
        if (src) next.set(`${after + i},${c}`, structuredClone(src));
      }
    }
    this.cells = next;
    // shift merges
    const added: number[][] = [];
    this.merges = this.merges.map((m) => {
      const [minc, minr, maxc, maxr] = m;
      if (minr === cloneRow && maxr === cloneRow) {
        for (let i = 1; i <= count; i++) added.push([minc, after + i, maxc, after + i]);
      }
      if (minr > after) return [minc, minr + count, maxc, maxr + count];
      return m;
    });
    this.merges.push(...added);
    this.rows.splice(after, 0, ...Array(count).fill(this.rows[cloneRow - 1]));
    this.shifts.push({ after, count });
  }

  setRowHeight(r: number, h: number) {
    this.rows[r - 1] = h;
  }

  set(addr: string, text: string, opts: SetOpts = {}) {
    const [r, c] = parseAddr(addr);
    this.setRC(r, c, text, opts);
  }
  setRC(r: number, c: number, text: string, opts: SetOpts = {}) {
    this.items.set(`${r},${c}`, { text, ...opts });
  }
  /** Set a cell by original-template address (row mapped through insertRows). */
  setO(addr: string, text: string, opts: SetOpts = {}) {
    const [r, c] = parseAddr(addr);
    this.setRC(this.mapRow(r), c, text, opts);
  }

  private mergeAt(r: number, c: number): number[] | undefined {
    return this.merges.find((m) => c >= m[0] && c <= m[2] && r >= m[1] && r <= m[3]);
  }

  render(page: PDFPage, fonts: Fonts, lay: Layout) {
    const { ox, oy, scale: s } = lay;
    const X = (x: number) => ox + x * s;
    const Y = (y: number) => oy - y * s;
    const nR = this.rows.length;
    const nC = this.cols.length;

    // 1. fills
    for (let r = 1; r <= nR; r++) {
      for (let c = 1; c <= nC; c++) {
        const cell = this.cells.get(`${r},${c}`);
        if (!cell?.fill) continue;
        const m = this.mergeAt(r, c);
        if (m && (m[1] !== r || m[0] !== c)) continue; // painted by owner
        const rc = m ? this.rect(m[1], m[0], m[3], m[2]) : this.rect(r, c);
        page.drawRectangle({ x: X(rc.x), y: Y(rc.y + rc.h), width: rc.w * s, height: rc.h * s, color: hex(cell.fill) });
      }
    }

    // 2. text
    for (let r = 1; r <= nR; r++) {
      for (let c = 1; c <= nC; c++) {
        const cell = this.cells.get(`${r},${c}`);
        const item = this.items.get(`${r},${c}`);
        const m = this.mergeAt(r, c);
        if (m && (m[1] !== r || m[0] !== c)) continue;
        const text = item ? item.text : cell?.v;
        if (!text) continue;
        const c2 = m ? m[2] : c;
        const r2 = m ? m[3] : r;
        this.drawText(page, fonts, lay, r, c, r2, c2, text, cell, item);
      }
    }

    // 3. borders
    for (let r = 1; r <= nR; r++) {
      for (let c = 1; c <= nC; c++) {
        const cell = this.cells.get(`${r},${c}`);
        if (!cell?.b) continue;
        const m = this.mergeAt(r, c);
        let rc: { x: number; y: number; w: number; h: number };
        let allow = { l: true, r: true, t: true, b: true };
        if (m) {
          // draw sides only on the merge perimeter, using the cell's own border
          rc = this.rect(r, c);
          allow = { l: c === m[0], r: c === m[2], t: r === m[1], b: r === m[3] };
        } else rc = this.rect(r, c);
        const line = (side: Side | undefined, x1: number, y1: number, x2: number, y2: number) => {
          if (!side) return;
          const [style, col] = side;
          const w = Math.max((BORDER_W[style] ?? 0.6) * (style === "medium" || style === "thick" ? 0.8 : 1) * Math.max(s, 0.75), 0.35);
          const dash = style === "dotted" ? [0.6, 1.2] : style === "dashed" || style === "mediumDashed" ? [2.5, 1.5] : undefined;
          const draw = (dx: number, dy: number) =>
            page.drawLine({
              start: { x: X(x1) + dx, y: Y(y1) + dy },
              end: { x: X(x2) + dx, y: Y(y2) + dy },
              thickness: w,
              color: hex(col),
              dashArray: dash,
            });
          if (style === "double") {
            const horiz = y1 === y2;
            draw(horiz ? 0 : -0.7, horiz ? 0.7 : 0);
            draw(horiz ? 0 : 0.7, horiz ? -0.7 : 0);
          } else draw(0, 0);
        };
        if (allow.t) line(cell.b.t, rc.x, rc.y, rc.x + rc.w, rc.y);
        if (allow.b) line(cell.b.b, rc.x, rc.y + rc.h, rc.x + rc.w, rc.y + rc.h);
        if (allow.l) line(cell.b.l, rc.x, rc.y, rc.x, rc.y + rc.h);
        if (allow.r) line(cell.b.r, rc.x + rc.w, rc.y, rc.x + rc.w, rc.y + rc.h);
      }
    }
  }

  private pickFont(fonts: Fonts, name: string, bold: boolean, italic: boolean): PDFFont {
    if (/times/i.test(name)) return italic ? fonts.serifItalic : fonts.serif;
    if (bold && italic) return fonts.sansBoldItalic;
    if (bold) return fonts.sansBold;
    if (italic) return fonts.sansItalic;
    return fonts.sans;
  }

  private drawText(
    page: PDFPage,
    fonts: Fonts,
    lay: Layout,
    r: number,
    c: number,
    r2: number,
    c2: number,
    raw: string,
    cell: TCell | undefined,
    item: Item | undefined,
  ) {
    const { ox, oy, scale: s } = lay;
    const fname = cell?.f?.[0] ?? "Arial";
    const baseSize = item?.size ?? cell?.f?.[1] ?? 10;
    const bold = item?.bold ?? !!cell?.f?.[2];
    const italic = item?.italic ?? !!cell?.f?.[3];
    const underline = !!cell?.f?.[4];
    const font = this.pickFont(fonts, fname, bold, italic);
    const text = safeText(font, raw);
    const hAlign = item?.align ?? (cell?.a?.[0] === "center" || cell?.a?.[0] === "right" ? cell.a[0] : "left");
    const vAlign = item?.valign ?? (cell?.a?.[1] === "top" ? "top" : cell?.a?.[1] === "bottom" ? "bottom" : cell?.a?.[1] === "center" ? "center" : "bottom");
    const wrap = item?.wrap ?? !!cell?.a?.[2];
    const indent = (cell?.a?.[3] ?? 0) * 6;
    const rc = this.rect(r, c, r2, c2);
    const PAD = 2.2;
    let availW = rc.w - PAD * 2 - indent;

    // left aligned, unwrapped text may overflow into empty neighbours on the same row
    let extra = 0;
    if (!wrap && hAlign === "left" && r === r2) {
      for (let cc = c2 + 1; cc <= this.cols.length; cc++) {
        if (this.cells.get(`${r},${cc}`)?.v || this.items.get(`${r},${cc}`)?.text) break;
        extra += this.cols[cc - 1];
      }
    }

    if (item?.accounting) {
      const colr = hex(item.color);
      const num = safeText(font, raw);
      const size = baseSize;
      const y0 = oy - (rc.y + rc.h / 2) * s - size * 0.35 * s;
      page.drawText(item.currency ?? "Rp", { x: ox + (rc.x + PAD) * s, y: y0, size: size * s, font, color: colr });
      const w = font.widthOfTextAtSize(num, size * s);
      page.drawText(num, { x: ox + (rc.x + rc.w - PAD) * s - w, y: y0, size: size * s, font, color: colr });
      return;
    }

    const colr = hex(item?.color);
    let size = baseSize;
    const lineH = (sz: number) => sz * 1.17;
    let lines: string[];
    const measure = (t: string, sz: number) => font.widthOfTextAtSize(t, sz);
    if (wrap) {
      const wrapIt = (sz: number) => {
        const out: string[] = [];
        for (const para of text.split("\n")) {
          let cur = "";
          for (const word of para.split(" ")) {
            const test = cur ? cur + " " + word : word;
            if (measure(test, sz) <= availW || !cur) cur = test;
            else {
              out.push(cur);
              cur = word;
            }
          }
          out.push(cur);
        }
        return out;
      };
      lines = wrapIt(size);
      while (lines.length * lineH(size) > rc.h - 1 && size > baseSize * 0.7) {
        size -= 0.5;
        lines = wrapIt(size);
      }
    } else {
      lines = text.split("\n");
      const widest = Math.max(...lines.map((l) => measure(l, size)));
      const room = availW + extra;
      if (widest > room) size = Math.max(size * (room / widest), baseSize * 0.55);
    }
    const blockH = lines.length * lineH(size);
    let top: number;
    if (vAlign === "top") top = rc.y + 1;
    else if (vAlign === "bottom") top = rc.y + rc.h - blockH - 0.5;
    else top = rc.y + (rc.h - blockH) / 2;
    lines.forEach((ln, i) => {
      const w = measure(ln, size);
      let x: number;
      if (hAlign === "center") x = rc.x + (rc.w - w) / 2;
      else if (hAlign === "right") x = rc.x + rc.w - PAD - w;
      else x = rc.x + PAD + indent;
      const baseline = top + i * lineH(size) + size * 0.92;
      page.drawText(ln, { x: ox + x * s, y: oy - baseline * s, size: size * s, font, color: colr });
      if (underline) {
        page.drawLine({
          start: { x: ox + x * s, y: oy - (baseline + 1.2) * s },
          end: { x: ox + (x + w) * s, y: oy - (baseline + 1.2) * s },
          thickness: Math.max(0.4, size * s * 0.06),
          color: colr,
        });
      }
    });
  }
}

/* ---- drawing helpers for shapes (positions in sheet points) ---- */
export function drawBox(page: PDFPage, lay: Layout, x: number, y: number, w: number, h: number, lw = 1.5) {
  page.drawRectangle({
    x: lay.ox + x * lay.scale,
    y: lay.oy - (y + h) * lay.scale,
    width: w * lay.scale,
    height: h * lay.scale,
    borderColor: rgb(0, 0, 0),
    borderWidth: Math.max(lw * lay.scale, 0.5),
    color: rgb(1, 1, 1),
  });
}
export function drawBracketPair(page: PDFPage, lay: Layout, x: number, y: number, w: number, h: number) {
  const s = lay.scale;
  const lw = Math.max(0.7 * s, 0.4);
  const tick = Math.min(h * 0.22, 3);
  const L = lay.ox + x * s;
  const R = lay.ox + (x + w) * s;
  const T = lay.oy - y * s;
  const B = lay.oy - (y + h) * s;
  const t = tick * s;
  const seg = (x1: number, y1: number, x2: number, y2: number) =>
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: lw, color: rgb(0, 0, 0) });
  seg(L, T, L, B); seg(L, T, L + t, T); seg(L, B, L + t, B);
  seg(R, T, R, B); seg(R, T, R - t, T); seg(R, B, R - t, B);
}
export function drawLineS(page: PDFPage, lay: Layout, x1: number, y1: number, x2: number, y2: number, lw = 0.75) {
  page.drawLine({
    start: { x: lay.ox + x1 * lay.scale, y: lay.oy - y1 * lay.scale },
    end: { x: lay.ox + x2 * lay.scale, y: lay.oy - y2 * lay.scale },
    thickness: Math.max(lw * lay.scale, 0.4),
    color: rgb(0, 0, 0),
  });
}
export function drawTextS(
  page: PDFPage, lay: Layout, font: PDFFont, text: string,
  x: number, y: number, w: number, h: number, size: number,
  align: "left" | "center" | "right" = "left", valign: "top" | "center" = "center",
) {
  const t = safeText(font, text);
  const s = lay.scale;
  let sz = size;
  const tw = font.widthOfTextAtSize(t, sz);
  if (tw > w) sz = size * (w / tw);
  const wd = font.widthOfTextAtSize(t, sz);
  const px = align === "center" ? x + (w - wd) / 2 : align === "right" ? x + w - wd : x;
  const py = valign === "center" ? y + (h - sz) / 2 + sz * 0.85 : y + sz * 0.95;
  page.drawText(t, { x: lay.ox + px * s, y: lay.oy - py * s, size: sz * s, font, color: rgb(0, 0, 0) });
}
export async function drawPng(
  doc: PDFDocument, page: PDFPage, lay: Layout, bytes: Uint8Array, x: number, y: number, w: number, h: number, kind: "png" | "jpg" = "png", fit = true,
) {
  const img = kind === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  let dw = w, dh = h, dx = x, dy = y;
  if (fit) {
    const k = Math.min(w / img.width, h / img.height);
    dw = img.width * k; dh = img.height * k;
    dx = x + (w - dw) / 2; dy = y + (h - dh) / 2;
  }
  page.drawImage(img, { x: lay.ox + dx * lay.scale, y: lay.oy - (dy + dh) * lay.scale, width: dw * lay.scale, height: dh * lay.scale });
}
export { degrees };
