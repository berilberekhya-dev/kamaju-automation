import type { AnyRecord } from "../types";
import type { Store, StoredFile } from "./types";

/** Talks to the private Google Apps Script web app (apps-script/Code.gs).
 *  The script URL is public by nature, so every call carries a shared secret. */
async function call<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const url = process.env.GAS_URL;
  const secret = process.env.GAS_SECRET;
  if (!url || !secret) throw new Error("GAS_URL / GAS_SECRET are not configured");
  const res = await fetch(url, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" }, // avoids a CORS-style preflight on the script side
    body: JSON.stringify({ secret, action, ...payload }),
    cache: "no-store",
  });
  const text = await res.text();
  let json: { ok: boolean; error?: string; data?: T };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Apps Script returned a non-JSON answer (HTTP ${res.status}). Check the deployment access ("Anyone").`);
  }
  if (!json.ok) throw new Error(`Apps Script error: ${json.error}`);
  return json.data as T;
}

const small = new Map<string, StoredFile>();

// Every Apps Script call costs about 1.5-2 s, so reads are kept for a few seconds while this server
// instance lives (and concurrent identical reads share one call). Our own writes update the cache;
// code that is about to change a record reads with { fresh: true }.
const TTL_RECORDS = 20_000, TTL_SETTINGS = 60_000;
type Hit<T> = { at: number; p: Promise<T> };
const recs = new Map<string, Hit<string | null>>();
const lists = new Map<string, Hit<string[]>>();
const settings = new Map<string, Hit<string | null>>();
function cached<T>(m: Map<string, Hit<T>>, key: string, ttl: number, fresh: boolean | undefined, load: () => Promise<T>): Promise<T> {
  const hit = m.get(key);
  if (!fresh && hit && Date.now() - hit.at < ttl) return hit.p;
  const p = load();
  m.set(key, { at: Date.now(), p });
  p.catch(() => { if (m.get(key)?.p === p) m.delete(key); });
  return p;
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");

export const gasStore: Store = {
  async putRecord(rec) {
    lists.clear();
    recs.delete(rec.code);
    await call("putRecord", {
      code: rec.code,
      type: rec.type,
      status: rec.status,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      nama: rec.data.nama,
      nrp: rec.data.nrp,
      json: JSON.stringify(rec),
    });
    recs.set(rec.code, { at: Date.now(), p: Promise.resolve(JSON.stringify(rec)) });
    lists.clear();
  },
  async getRecord(code, opts) {
    const r = await cached(recs, code, TTL_RECORDS, opts?.fresh, () => call<string | null>("getRecord", { code }));
    return r ? (JSON.parse(r) as AnyRecord) : null; // parsed per caller: callers change what they get
  },
  async listRecords(type, opts) {
    const rows = await cached(lists, type ?? "all", TTL_RECORDS, opts?.fresh, () => call<string[]>("listRecords", { type: type ?? null }));
    return rows.map((j) => JSON.parse(j) as AnyRecord);
  },
  async putFile(name, mime, bytes, kind = "upload") {
    return call<string>("putFile", { name, mime, kind, base64: b64(bytes) });
  },
  async getFile(fileId): Promise<StoredFile | null> {
    const hit = small.get(fileId);
    if (hit) return hit;
    const f = await call<{ name: string; mime: string; base64: string } | null>("getFile", { fileId });
    if (!f) return null;
    const out = { name: f.name, mime: f.mime, bytes: new Uint8Array(Buffer.from(f.base64, "base64")) };
    // a file id never changes its content, so small images (signatures) are kept while this server instance lives
    if (out.bytes.length < 300_000) {
      if (small.size >= 60) small.delete(small.keys().next().value!);
      small.set(fileId, out);
    }
    return out;
  },
  async getSetting(key) {
    return cached(settings, key, TTL_SETTINGS, false, () => call<string | null>("getSetting", { key }));
  },
  async putSetting(key, value) {
    settings.delete(key);
    await call("putSetting", { key, value });
    settings.set(key, { at: Date.now(), p: Promise.resolve(value) });
  },
};
