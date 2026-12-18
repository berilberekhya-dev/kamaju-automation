import { NextResponse } from "next/server";
import { stInput } from "@/lib/schemas";
import { createSt, publicView } from "@/lib/service";
import { handle } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const input = stInput.parse(await req.json());
    const rec = await createSt(input);
    return NextResponse.json({ code: rec.code, view: await publicView(rec) }, { status: 201 });
  } catch (e) {
    return handle(e);
  }
}
