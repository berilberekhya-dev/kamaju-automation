import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { handle, normCode, requireAdmin } from "@/lib/http";
import { HttpError, approve, nextStep, reject, undoLast, chainView, stepLabel } from "@/lib/service";
import { getSigners } from "@/lib/signers";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    await requireAdmin();
    const [rec, signers] = await Promise.all([getStore().getRecord(normCode((await ctx.params).code), { fresh: true }), getSigners()]);
    if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
    const { signatureFileId: _s, ...rest } = rec;
    void _s;
    const next = nextStep(rec);
    return NextResponse.json({
      ...rest,
      next: next ? { step: next.step, label: stepLabel(rec, next, signers) } : null,
      chain: chainView(rec, signers),
    });
  } catch (e) {
    return handle(e);
  }
}

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), step: z.string() }),
  z.object({ action: z.literal("undo") }),
  z.object({ action: z.literal("reject"), note: z.string().trim().min(1, "Alasan penolakan wajib diisi").max(300) }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    await requireAdmin();
    const code = normCode((await ctx.params).code);
    const a = action.parse(await req.json());
    const rec = a.action === "approve" ? await approve(code, a.step) : a.action === "undo" ? await undoLast(code) : await reject(code, a.note);
    return NextResponse.json({ status: rec.status });
  } catch (e) {
    return handle(e);
  }
}
