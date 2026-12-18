export interface Row { code: string; type: "st" | "tum" | "deklarasi"; status: string; nama: string; nrp: string; createdAt: string; next: string | null; done: number; total: number }

const KEY = "admin:records";
let running: Promise<Row[]> | null = null;

/** What the list looked like last time: shown instantly while the fresh list loads. */
export function cachedRows(): Row[] | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
}
export function clearRows() { localStorage.removeItem(KEY); Object.keys(localStorage).filter((k) => k.startsWith("admin:rec:")).forEach((k) => localStorage.removeItem(k)); }

/** Fetch the list and remember it. Calls overlap safely (login starts one, the dashboard joins it). */
export function refreshRows(): Promise<Row[]> {
  return (running ??= fetch("/api/admin/records")
    .then(async (r) => {
      const j = await r.json();
      if (!r.ok) { if (r.status === 401) clearRows(); throw new Error(j.error ?? "Gagal memuat"); }
      localStorage.setItem(KEY, JSON.stringify(j));
      return j as Row[];
    })
    .finally(() => { running = null; }));
}

/* ---- one document (the admin detail page) ---- */
/* eslint-disable @typescript-eslint/no-explicit-any */
const recKey = (code: string) => `admin:rec:${code}`;
export function cachedRec(code: string): any | null {
  try { return JSON.parse(localStorage.getItem(recKey(code)) ?? "null"); } catch { return null; }
}
export function saveRec(code: string, rec: unknown) {
  try { localStorage.setItem(recKey(code), JSON.stringify(rec)); } catch { /* full: skip */ }
}
const recRuns = new Map<string, Promise<any>>();
/** Fetch one document and remember it. Hovering a list row starts this, so the page opens ready. */
export function fetchRec(code: string): Promise<any> {
  let p = recRuns.get(code);
  if (!p) {
    p = fetch(`/api/admin/records/${code}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok) throw Object.assign(new Error(j.error ?? "Gagal memuat"), { status: r.status });
      saveRec(code, j);
      return j;
    }).finally(() => recRuns.delete(code));
    recRuns.set(code, p);
  }
  return p;
}
/** After a change, keep the remembered list row in step (the next refresh confirms it). */
export function patchRow(code: string, f: (r: Row) => Row) {
  const rows = cachedRows();
  if (rows) localStorage.setItem(KEY, JSON.stringify(rows.map((r) => (r.code === code ? f(r) : r))));
}
