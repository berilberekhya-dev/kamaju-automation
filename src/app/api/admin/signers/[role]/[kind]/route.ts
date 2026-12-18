import { NextResponse } from "next/server";
import { handle, requireAdmin } from "@/lib/http";
import { HttpError } from "@/lib/service";
import { getSignerImage, roleOf } from "@/lib/signers";

export const runtime = "nodejs";

/** Admin: the current signature or paraf image of one role. */
export async function GET(_req: Request, ctx: { params: Promise<{ role: string; kind: string }> }) {
  try {
    await requireAdmin();
    const p = await ctx.params;
    if (p.kind !== "signature" && p.kind !== "paraf") throw new HttpError(404, "Tidak dikenal");
    const bytes = await getSignerImage(roleOf(p.role), p.kind);
    if (!bytes) throw new HttpError(404, "Belum ada");
    return new NextResponse(Buffer.from(bytes), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
  } catch (e) {
    return handle(e);
  }
}
