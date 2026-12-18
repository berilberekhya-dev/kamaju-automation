import { NextResponse } from "next/server";
import { handle, requireAdmin } from "@/lib/http";
import { fileIdOf, getSigners } from "@/lib/signers";
import { LEGACY_SLOTS } from "@/lib/types";

export const runtime = "nodejs";
/** Old endpoint, kept for scripts: which of the old four slots have an image. */
export async function GET() {
  try {
    await requireAdmin();
    const s = await getSigners();
    return NextResponse.json(Object.fromEntries(Object.entries(LEGACY_SLOTS).map(([k, v]) => [k, !!fileIdOf(s[v.role], v.kind)])));
  } catch (e) {
    return handle(e);
  }
}
