import { NextResponse } from "next/server";
import { deklarasiInput } from "@/lib/schemas";
import { createDeklarasi, publicView } from "@/lib/service";
import { handle } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const input = deklarasiInput.parse(await req.json());
    const rec = await createDeklarasi(input);
    return NextResponse.json({ code: rec.code, view: await publicView(rec) }, { status: 201 });
  } catch (e) {
    return handle(e);
  }
}
