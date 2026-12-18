import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handle, normCode } from "@/lib/http";
import { HttpError, publicView } from "@/lib/service";
import type { TumRecord } from "@/lib/types";

export const runtime = "nodejs";

/** Public: status of a TUM by its (unguessable) code. */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const rec = (await getStore().getRecord(code)) as TumRecord | null;
    if (!rec || rec.type !== "tum") throw new HttpError(404, "Kode TUM tidak ditemukan");
    return NextResponse.json({ ...(await publicView(rec)), stCode: rec.data.stCode });
  } catch (e) {
    return handle(e);
  }
}
