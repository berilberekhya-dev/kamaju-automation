import { celebrate } from "./celebrate";
import { saveView } from "./viewCache";

export type Kind = "st" | "tum" | "deklarasi";
export interface Entry { code: string; kind: Kind; payload: Record<string, unknown>; nama: string; nrp: string; error?: string; final?: boolean }

const PREFIX: Record<Kind, string> = { st: "ST", tum: "TUM", deklarasi: "DKL" };
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // same as the server's codes
const key = (code: string) => `outbox:${code}`;
const inflight = new Map<string, Promise<string | null>>();

function makeCode(kind: Kind) {
  const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(2, 10).replace(/-/g, "");
  const r = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${PREFIX[kind]}-${day}-${r}`;
}
const write = (e: Entry) => localStorage.setItem(key(e.code), JSON.stringify(e));

/** Keep the payload on this device until the server confirms it, then save in the background. */
export function enqueue(kind: Kind, payload: Record<string, unknown>, who: { nama: string; nrp: string }): string {
  const code = makeCode(kind);
  write({ code, kind, payload, ...who });
  void send(code);
  return code;
}
export function pending(code: string): Entry | null {
  try { return JSON.parse(localStorage.getItem(key(code)) ?? "null"); } catch { return null; }
}
export function pendingCodes(): string[] {
  return Object.keys(localStorage).filter((k) => k.startsWith("outbox:")).map((k) => k.slice(7));
}
export function discard(code: string) { localStorage.removeItem(key(code)); }

/** Save one queued submit. Resolves to null when saved, else the error text (the payload stays queued).
 *  A network error or 5xx is retried a few times; the server treats a repeated code as the same submit. */
export function send(code: string): Promise<string | null> {
  const running = inflight.get(code);
  if (running) return running;
  const p = (async () => {
    const e = pending(code);
    if (!e) return null;
    let msg = "Gagal menyimpan";
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise((r) => setTimeout(r, 1500 * i));
      try {
        const res = await fetch(`/api/${e.kind}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...e.payload, code }) });
        if (res.ok) {
          const j = await res.json().catch(() => ({}));
          if (j.view) saveView(code, j.view); // the status page opens from this, no second wait
          discard(code);
          celebrate("Terkirim"); // only now: the server has confirmed it
          return null;
        }
        const j = await res.json().catch(() => ({}));
        msg = j.error ?? msg;
        if (res.status < 500) { write({ ...e, error: msg, final: true }); return msg; } // the server said no: retrying won't help
      } catch { msg = "Tidak ada koneksi internet"; }
    }
    write({ ...e, error: msg });
    return msg;
  })().finally(() => inflight.delete(code));
  inflight.set(code, p);
  return p;
}
