import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handle, requireAdmin } from "@/lib/http";
import { CHAINS, nextStep, stepLabel } from "@/lib/service";
import { getSigners } from "@/lib/signers";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const type = new URL(req.url).searchParams.get("type");
    const [recs, signers] = await Promise.all([
      getStore().listRecords(type === "st" || type === "tum" || type === "deklarasi" ? type : undefined, { fresh: true }),
      getSigners(),
    ]);
    recs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return NextResponse.json(
      recs.map((r) => ({
        code: r.code, type: r.type, status: r.status, nama: r.data.nama, nrp: r.data.nrp,
        createdAt: r.createdAt, updatedAt: r.updatedAt,
        next: ((n) => (n ? stepLabel(r, n, signers) : null))(nextStep(r)),
        done: CHAINS[r.type].filter((s) => r.approvals[s.step]).length,
        total: CHAINS[r.type].length,
      })),
    );
  } catch (e) {
    return handle(e);
  }
}
