import { NextResponse } from "next/server";
import { handle, requireAdmin } from "@/lib/http";
import { getSigners } from "@/lib/signers";
import { SIGNER_ROLES } from "@/lib/types";

export const runtime = "nodejs";

/** Admin: the people who sign, with whether their images are in place (no file ids). */
export async function GET() {
  try {
    await requireAdmin();
    const all = await getSigners();
    return NextResponse.json(
      SIGNER_ROLES.map((r) => ({
        ...r,
        name: all[r.role].name,
        phone: r.role === "checker" ? all[r.role].phone ?? "" : undefined,
        hasSignature: !!all[r.role].signatureFileId,
        hasParaf: !!all[r.role].parafFileId,
        updatedAt: all[r.role].updatedAt ?? null,
        // changes whenever an image is replaced, so the browser never shows a stale picture
        version: `${all[r.role].signatureFileId ?? ""}${all[r.role].parafFileId ?? ""}`.slice(-24),
      })),
    );
  } catch (e) {
    return handle(e);
  }
}
