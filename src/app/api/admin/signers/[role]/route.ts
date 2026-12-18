import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, requireAdmin } from "@/lib/http";
import { HttpError, dataUrlToBytes } from "@/lib/service";
import { roleOf, updateSigner } from "@/lib/signers";
import { signatureDataUrl } from "@/lib/schemas";

export const runtime = "nodejs";

const body = z.object({
  name: z.string().trim().min(3, "Nama wajib diisi").max(60, "Nama terlalu panjang").optional(),
  signature: signatureDataUrl.optional(),
  paraf: signatureDataUrl.optional(),
});

/** Save one person as a package: name and/or new signature / paraf images (transparent PNGs,
 *  the browser removes the paper background and crops them first). */
export async function PUT(req: Request, ctx: { params: Promise<{ role: string }> }) {
  try {
    await requireAdmin();
    const role = roleOf((await ctx.params).role);
    const b = body.parse(await req.json());
    if (b.paraf && role !== "spv") throw new HttpError(400, "Paraf hanya untuk SPV");
    if (!b.name && !b.signature && !b.paraf) throw new HttpError(400, "Tidak ada yang diubah");
    const s = await updateSigner(role, {
      name: b.name,
      signature: b.signature ? dataUrlToBytes(b.signature) : undefined,
      paraf: b.paraf ? dataUrlToBytes(b.paraf) : undefined,
    });
    return NextResponse.json({ ok: true, name: s.name });
  } catch (e) {
    return handle(e);
  }
}
