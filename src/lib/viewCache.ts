/* What this device last saw of a document's status page, so the page (and the TUM / Deklarasi form
 * that starts from it) can open at once while a fresh copy loads. Status pages are public by code. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const key = (code: string) => `view:${code.toUpperCase()}`;

export function cachedView(code: string): any | null {
  try { return JSON.parse(localStorage.getItem(key(code)) ?? "null"); } catch { return null; }
}
export function saveView(code: string, view: unknown) {
  try { localStorage.setItem(key(code), JSON.stringify(view)); } catch { /* storage full: just skip caching */ }
}
/** Load a status view, remember it. `kind` is the api folder: st, tum or deklarasi. */
export async function fetchView(kind: string, code: string): Promise<{ ok: boolean; status: number; json: any }> {
  const r = await fetch(`/api/${kind}/${encodeURIComponent(code)}`);
  const json = await r.json();
  if (r.ok) saveView(code, json);
  return { ok: r.ok, status: r.status, json };
}
