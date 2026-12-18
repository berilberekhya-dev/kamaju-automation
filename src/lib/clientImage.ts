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

/** Prepare a signature/paraf photo: remove the paper (also grey or unevenly lit paper),
 *  drop specks, crop tight to the ink and cap the size. `strength` 0..1: higher keeps
 *  fainter strokes, lower removes more shadow. Returns a transparent PNG data URL. */
export async function signatureFromFile(file: File | Blob, strength = 0.5): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * k)), H = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; // a PNG that is already transparent counts as white paper
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bmp, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];

  // 1. paper brightness per block (a bright percentile, so ink doesn't count), then smoothed:
  //    this follows shadows and lamp light across the photo
  const B = Math.max(16, Math.round(Math.max(W, H) / 24));
  const bw = Math.ceil(W / B), bh = Math.ceil(H / B);
  const paper = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hist.fill(0);
    let n = 0;
    for (let y = by * B; y < Math.min(H, by * B + B); y++) for (let x = bx * B; x < Math.min(W, bx * B + B); x++) { hist[L[y * W + x] | 0]++; n++; }
    let acc = 0, v = 255;
    for (let t = 255; t >= 0; t--) { acc += hist[t]; if (acc >= n * 0.25) { v = t; break; } }
    paper[by * bw + bx] = v;
  }
  const bgAt = (x: number, y: number) => {
    const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5)), fy = Math.min(bh - 1, Math.max(0, y / B - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const top = paper[y0 * bw + x0] * (1 - tx) + paper[y0 * bw + x1] * tx;
    const bot = paper[y1 * bw + x0] * (1 - tx) + paper[y1 * bw + x1] * tx;
    return top * (1 - ty) + bot * ty;
  };

  // 2. how much darker than the paper each pixel is -> alpha
  const lo = 0.2 - 0.12 * strength; // below this: paper
  const hi = lo + 0.22; // above this: full ink
  const A = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const bg = Math.max(40, bgAt(x, y));
    const ink = (bg - L[i]) / bg;
    A[i] = ink <= lo ? 0 : ink >= hi ? 255 : Math.round(((ink - lo) / (hi - lo)) * 255);
  }

  // 3. drop specks: connected pieces much smaller than the biggest stroke
  const seen = new Int32Array(W * H).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (A[i] < 60 || seen[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    stack.push(i); seen[i] = id;
    while (stack.length) {
      const p = stack.pop()!; n++;
      const px = p % W, py = (p - px) / W;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const qx = px + dx, qy = py + dy;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        const q = qy * W + qx;
        if (A[q] >= 60 && seen[q] < 0) { seen[q] = id; stack.push(q); }
      }
    }
    sizes.push(n);
  }
  if (!sizes.length) throw new Error("Tanda tangan tidak terdeteksi. Coba foto lebih dekat dengan cahaya terang, atau naikkan kepekatan");
  const biggest = Math.max(...sizes);
  const keep = sizes.map((n) => n >= Math.max(12, biggest * 0.02));

  // 4. ink colour: the pen's own colour, a little darker so faint photos print well
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let i = 0; i < W * H; i++) {
    const id = seen[i];
    let a = A[i];
    if (id < 0 ? a > 0 && !nearKept(i) : !keep[id]) a = 0;
    d[i * 4] = d[i * 4] * 0.75; d[i * 4 + 1] = d[i * 4 + 1] * 0.75; d[i * 4 + 2] = d[i * 4 + 2] * 0.75;
    d[i * 4 + 3] = a;
    if (a > 40) {
      const x = i % W, y = (i - x) / W;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  /** faint edge pixels (not part of any piece) stay only next to a kept stroke */
  function nearKept(i: number) {
    const x = i % W, y = (i - x) / W;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const qx = x + dx, qy = y + dy;
      if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
      const id = seen[qy * W + qx];
      if (id >= 0 && keep[id]) return true;
    }
    return false;
  }
  if (maxX < minX) throw new Error("Tanda tangan tidak terdeteksi pada gambar");
  ctx.clearRect(0, 0, W, H);
  ctx.putImageData(img, 0, 0);
  return cropToPng(c, minX, minY, maxX, maxY);
}

/** Crop a canvas to a box (plus a small margin) and cap the width, as a PNG data URL. */
export function cropToPng(c: HTMLCanvasElement, minX: number, minY: number, maxX: number, maxY: number, maxW = 700): string {
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.02) + 2;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(c.width - 1, maxX + pad); maxY = Math.min(c.height - 1, maxY + pad);
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const kk = Math.min(1, maxW / w);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w * kk)); out.height = Math.max(1, Math.round(h * kk));
  const o = out.getContext("2d")!;
  o.imageSmoothingQuality = "high";
  o.drawImage(c, minX, minY, w, h, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export const rupiah = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
export const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;
