import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handle, normCode } from "@/lib/http";
import { getSigners } from "@/lib/signers";
import { HttpError, publicView } from "@/lib/service";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const [rec, signers] = await Promise.all([getStore().getRecord(code), getSigners()]);
    if (!rec || rec.type !== "deklarasi") throw new HttpError(404, "Kode deklarasi tidak ditemukan");
    return NextResponse.json(await publicView(rec, signers));
  } catch (e) {
    return handle(e);
  }
}
