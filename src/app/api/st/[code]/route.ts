import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handle, normCode } from "@/lib/http";
import { HttpError, publicView } from "@/lib/service";
import { totalEstimasi } from "@/lib/pdf/st";
import type { StRecord } from "@/lib/types";

export const runtime = "nodejs";

/** Public: status of an ST by its (unguessable) code. When approved, also returns the
 *  fields the Deklarasi form pre-fills from. */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    const rec = (await getStore().getRecord(code)) as StRecord | null;
    if (!rec || rec.type !== "st") throw new HttpError(404, "Kode ST tidak ditemukan");
    const view = publicView(rec);
    const prefill =
      rec.status === "APPROVED"
        ? {
            nrp: rec.data.nrp, nama: rec.data.nama, divisi: rec.data.divisi, department: rec.data.department,
            statusJob: "FIELD", serialNumber: rec.data.serialNumber ?? "", beban: "PERUSAHAAN",
            daerahTujuan: rec.data.daerahTujuan, keperluanDinas: rec.data.keperluanDinas,
            tglBerangkat: rec.data.tglBerangkat, tglKembali: rec.data.tglKembali,
            uangMuka: totalEstimasi(rec.data),
          }
        : null;
    return NextResponse.json({ ...view, prefill });
  } catch (e) {
    return handle(e);
  }
}
