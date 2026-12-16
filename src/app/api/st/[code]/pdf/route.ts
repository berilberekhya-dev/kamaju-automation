import { getStore } from "@/lib/store";
import { handle, normCode, pdfResponse } from "@/lib/http";
import { HttpError, buildPdf } from "@/lib/service";
import { isAdmin } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const rec = await getStore().getRecord(code);
    if (!rec || rec.type !== "st") throw new HttpError(404, "Kode ST tidak ditemukan");
    if (rec.status !== "APPROVED" && !(await isAdmin())) {
      throw new HttpError(403, "PDF tersedia setelah Surat Tugas disetujui");
    }
    return pdfResponse(await buildPdf(rec), `Surat-Tugas-${rec.code}.pdf`);
  } catch (e) {
    return handle(e);
  }
}
