"use client";

/** Shrink a photo to <= maxSide px and re-encode as JPEG so uploads stay well under Vercel's 4.5 MB limit. */
export async function compressToJpeg(file: File, maxSide = 1600, quality = 0.72): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Gagal memproses gambar"))), "image/jpeg", quality));
}

export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

/** Prepare a signature/paraf photo: make white-ish pixels transparent, crop to content, cap width. */
export async function signatureFromFile(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 700 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let minX = c.width, minY = c.height, maxX = 0, maxY = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // fade from opaque (dark ink) to transparent (paper)
    const a = lum > 235 ? 0 : lum < 150 ? 255 : Math.round(((235 - lum) / 85) * 255);
    d[i + 3] = Math.min(d[i + 3], a);
    if (d[i + 3] > 20) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX <= minX) throw new Error("Tanda tangan tidak terdeteksi pada gambar");
  ctx.putImageData(img, 0, 0);
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1; out.height = maxY - minY + 1;
  out.getContext("2d")!.drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export const rupiah = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
export const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;
