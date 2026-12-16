import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { handle, requireAdmin } from "@/lib/http";
import { HttpError, dataUrlToBytes, getSignature } from "@/lib/service";
import { SIGNATURE_SLOTS, SignatureKey } from "@/lib/types";
import { signatureDataUrl } from "@/lib/schemas";

export const runtime = "nodejs";

function keyOf(raw: string): SignatureKey {
  const k = SIGNATURE_SLOTS.find((s) => s.key === raw);
  if (!k) throw new HttpError(404, "Slot tanda tangan tidak dikenal");
  return k.key;
}

export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    await requireAdmin();
    const bytes = await getSignature(keyOf((await ctx.params).key));
    if (!bytes) throw new HttpError(404, "Belum diunggah");
    return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
  } catch (e) {
    return handle(e);
  }
}

/** Body: { image: "data:image/png;base64,..." } (the browser removes the white background first) */
export async function PUT(req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    await requireAdmin();
    const key = keyOf((await ctx.params).key);
    const { image } = z.object({ image: signatureDataUrl }).parse(await req.json());
    const store = getStore();
    const id = await store.putFile(`ttd-${key}.png`, "image/png", dataUrlToBytes(image));
    await store.putSetting(`sig:${key}`, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
