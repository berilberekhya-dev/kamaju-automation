import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "kmj_admin";
const TTL_MS = 1000 * 60 * 60 * 12;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is not set (min 16 chars)");
  return s;
}
const sign = (v: string) => crypto.createHmac("sha256", secret()).update(v).digest("base64url");

export function checkPassword(input: string): boolean {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return false;
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(pw).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function startSession() {
  const exp = String(Date.now() + TTL_MS);
  (await cookies()).set(COOKIE, `${exp}.${sign(exp)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
}
export async function endSession() {
  (await cookies()).delete(COOKIE);
}
export async function isAdmin(): Promise<boolean> {
  try {
    const v = (await cookies()).get(COOKIE)?.value;
    if (!v) return false;
    const [exp, mac] = v.split(".");
    if (!exp || !mac) return false;
    const good = sign(exp);
    if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return false;
    return Number(exp) > Date.now();
  } catch {
    return false;
  }
}
