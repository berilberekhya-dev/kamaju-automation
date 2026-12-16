import { getStore } from "@/lib/store";
import { handle, normCode, pdfResponse } from "@/lib/http";
import { HttpError, buildPdf } from "@/lib/service";
import { isAdmin } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Admin: any stage (partial downloads). Everyone else: only once fully approved. */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const rec = await getStore().getRecord(code);
    if (!rec || rec.type !== "deklarasi") throw new HttpError(404, "Kode deklarasi tidak ditemukan");
    if (rec.status !== "APPROVED" && !(await isAdmin())) {
      throw new HttpError(403, "PDF tersedia setelah semua pihak menandatangani");
    }
    return pdfResponse(await buildPdf(rec), `Deklarasi-${rec.code}.pdf`);
  } catch (e) {
    return handle(e);
  }
}
