import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getSigners } from "@/lib/signers";

export const runtime = "nodejs";

/** Public: who to chat on WhatsApp when someone forgot a code (the current admin). */
export async function GET() {
  try {
    const { checker } = await getSigners();
    return NextResponse.json({ name: checker.name, phone: checker.phone ?? "" }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    return handle(e);
  }
}
