import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { handle, normCode, requireAdmin } from "@/lib/http";
import { HttpError, approve, nextStep, reject, undoLast, CHAINS } from "@/lib/service";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    await requireAdmin();
    const rec = await getStore().getRecord(normCode((await ctx.params).code));
    if (!rec) throw new HttpError(404, "Dokumen tidak ditemukan");
    const { signatureFileId: _s, ...rest } = rec;
    void _s;
    return NextResponse.json({
      ...rest,
      next: nextStep(rec),
      chain: CHAINS[rec.type].map((s) => ({ step: s.step, label: s.label, at: rec.approvals[s.step]?.at ?? null })),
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
