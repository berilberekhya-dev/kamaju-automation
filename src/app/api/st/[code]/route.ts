import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handle, normCode } from "@/lib/http";
import { HttpError, publicView, tumsOf, uangMukaOf } from "@/lib/service";
import { getSigners } from "@/lib/signers";
import type { DeklarasiRecord, TumRecord } from "@/lib/types";
import { TUM_LIMIT, type StRecord } from "@/lib/types";

export const runtime = "nodejs";

/** Public: status of an ST by its (unguessable) code. When approved, also returns the
 *  the fields the Deklarasi and TUM forms pre-fill from. */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normCode((await ctx.params).code);
    // one round of Apps Script calls, not four in a row (each takes ~2 s)
    const [rec, signers, allTums, allDkl] = await Promise.all([
      getStore().getRecord(code) as Promise<StRecord | null>,
      getSigners(),
      getStore().listRecords("tum") as Promise<TumRecord[]>,
      getStore().listRecords("deklarasi") as Promise<DeklarasiRecord[]>,
    ]);
    if (!rec || rec.type !== "st") throw new HttpError(404, "Kode ST tidak ditemukan");
    const view = await publicView(rec, signers);
    const approved = rec.status === "APPROVED";
    const tums = approved ? allTums.filter((t) => t.data.stCode === rec.code) : [];
    const prefill =
      approved
        ? {
            nrp: rec.data.nrp, nama: rec.data.nama, divisi: rec.data.divisi, department: rec.data.department,
            statusJob: "FIELD", serialNumber: rec.data.serialNumber ?? "", beban: "PERUSAHAAN",
            daerahTujuan: rec.data.daerahTujuan, keperluanDinas: rec.data.keperluanDinas,
            tglBerangkat: rec.data.tglBerangkat, tglKembali: rec.data.tglKembali,
            uangMuka: uangMukaOf(rec, tums),
          }
        : null;
    // TUM form: every ST field except the amounts (the TUM asks for new money). One TUM per ST,
    // and none once the Deklarasi is in.
    const { estimasi: _e, ...stFields } = rec.data;
    void _e;
    const existing = tums.find((t) => t.status !== "REJECTED");
    const dklSent = approved && allDkl.some((d) => d.data.stCode === rec.code && d.status !== "REJECTED");
    const tum = approved
      ? { fields: stFields, limit: TUM_LIMIT, existing: existing?.code ?? null, deklarasiSent: dklSent }
      : null;
    return NextResponse.json({ ...view, prefill, tum });
  } catch (e) {
    return handle(e);
  }
}
