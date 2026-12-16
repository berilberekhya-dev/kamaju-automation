import { PDFDocument, PDFImage, PDFPage } from "pdf-lib";
import { LOGO_PNG } from "./logo";
import type { Layout } from "./grid";

export const EMU = 12700; // EMU per point

export function loadLogo(): Uint8Array {
  return LOGO_PNG;
}

export type SigImages = Partial<Record<string, Uint8Array>>;

/** Detect PNG vs JPEG from magic bytes. */
export function imageKind(bytes: Uint8Array): "png" | "jpg" {
  return bytes[0] === 0x89 && bytes[1] === 0x50 ? "png" : "jpg";
}

export async function embedImage(doc: PDFDocument, bytes: Uint8Array): Promise<PDFImage> {
  return imageKind(bytes) === "png" ? doc.embedPng(bytes) : doc.embedJpg(bytes);
}

/** Draw an image contained in a rectangle given in sheet points. */
export async function drawImageIn(
  doc: PDFDocument, page: PDFPage, lay: Layout, bytes: Uint8Array,
  x: number, y: number, w: number, h: number,
) {
  const img = await embedImage(doc, bytes);
  const k = Math.min(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  const dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
  page.drawImage(img, {
    x: lay.ox + dx * lay.scale,
    y: lay.oy - (dy + dh) * lay.scale,
    width: dw * lay.scale,
    height: dh * lay.scale,
  });
}
