import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { handle } from "@/lib/http";
import { HttpError } from "@/lib/service";
import type { StRecord } from "@/lib/types";

export const runtime = "nodejs";
const MAX_BYTES = 3_000_000; // Vercel request bodies are capped at 4.5 MB; base64 adds ~33%

const body = z.object({
  stCode: z.string().min(3).max(30),
  name: z.string().trim().min(1).max(120),
  mime: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  base64: z.string().min(10),
});

/** Receipt / proof-of-payment upload for a Deklarasi (one file per request). */
export async function POST(req: Request) {
  try {
    const b = body.parse(await req.json());
    const st = (await getStore().getRecord(b.stCode.trim().toUpperCase())) as StRecord | null;
    if (!st || st.type !== "st" || st.status !== "APPROVED") throw new HttpError(403, "Kode ST tidak valid");
    const bytes = new Uint8Array(Buffer.from(b.base64, "base64"));
    if (bytes.length > MAX_BYTES) throw new HttpError(413, "File terlalu besar (maks 3 MB). Foto akan dikecilkan otomatis, PDF harus lebih kecil.");
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    const okType = (b.mime === "image/png" && isPng) || (b.mime === "image/jpeg" && isJpg) || (b.mime === "application/pdf" && isPdf);
    if (!okType) throw new HttpError(400, "Isi file tidak sesuai dengan jenisnya");
    const fileId = await getStore().putFile(b.name, b.mime, bytes);
    return NextResponse.json({ fileId, name: b.name, mime: b.mime });
  } catch (e) {
    return handle(e);
  }
}
