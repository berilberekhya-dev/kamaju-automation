import { NextResponse } from "next/server";
import { z } from "zod";
import { checkPassword, startSession } from "@/lib/auth";
import { handle } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { password } = z.object({ password: z.string().max(200) }).parse(await req.json());
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    if (!checkPassword(password)) return NextResponse.json({ error: "Password salah" }, { status: 401 });
    await startSession();
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
