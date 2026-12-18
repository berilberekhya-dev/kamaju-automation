import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "./service";
import { isAdmin } from "./auth";
import { UnknownRole } from "./signers";

export function handle(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof UnknownRole) return NextResponse.json({ error: e.message }, { status: 404 });
  if (e instanceof ZodError) {
    const first = e.issues[0];
    return NextResponse.json({ error: first?.message ?? "Data tidak valid", field: first?.path.join("."), issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ error: "Terjadi kesalahan di server" }, { status: 500 });
}
export async function requireAdmin() {
  if (!(await isAdmin())) throw new HttpError(401, "Silakan login sebagai admin");
}
export const normCode = (c: string) => decodeURIComponent(c).trim().toUpperCase();
export function pdfResponse(bytes: Uint8Array, filename: string) {
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
