import { NextResponse } from "next/server";
import { tumInput } from "@/lib/schemas";
import { createTum } from "@/lib/service";
import { handle } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const input = tumInput.parse(await req.json());
    const rec = await createTum(input);
    return NextResponse.json({ code: rec.code }, { status: 201 });
  } catch (e) {
    return handle(e);
  }
}
