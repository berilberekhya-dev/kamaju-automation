import { NextResponse } from "next/server";
import { handle, requireAdmin } from "@/lib/http";
import { signatureStatus } from "@/lib/service";

export const runtime = "nodejs";
export async function GET() {
  try {
    await requireAdmin();
    return NextResponse.json(await signatureStatus());
  } catch (e) {
    return handle(e);
  }
}
