import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handle, normCode } from "@/lib/http";
import { HttpError, publicView } from "@/lib/service";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const rec = await getStore().getRecord(code);
    if (!rec || rec.type !== "deklarasi") throw new HttpError(404, "Kode deklarasi tidak ditemukan");
    return NextResponse.json(await publicView(rec));
  } catch (e) {
    return handle(e);
  }
}
