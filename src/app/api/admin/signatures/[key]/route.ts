import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, requireAdmin } from "@/lib/http";
import { HttpError, dataUrlToBytes } from "@/lib/service";
import { getLegacySignature, putLegacySignature } from "@/lib/signers";
import { LEGACY_SLOTS, SignatureKey } from "@/lib/types";
import { signatureDataUrl } from "@/lib/schemas";

export const runtime = "nodejs";

/** Old per-slot endpoint, kept for scripts. The admin screen uses /api/admin/signers. */
function keyOf(raw: string): SignatureKey {
  if (!(raw in LEGACY_SLOTS)) throw new HttpError(404, "Slot tanda tangan tidak dikenal");
  return raw as SignatureKey;
}

export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    await requireAdmin();
    const bytes = await getLegacySignature(keyOf((await ctx.params).key));
    if (!bytes) throw new HttpError(404, "Belum diunggah");
    return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
  } catch (e) {
    return handle(e);
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    await requireAdmin();
    const key = keyOf((await ctx.params).key);
    const { image } = z.object({ image: signatureDataUrl }).parse(await req.json());
    await putLegacySignature(key, dataUrlToBytes(image));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
