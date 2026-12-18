export interface Row { code: string; type: "st" | "tum" | "deklarasi"; status: string; nama: string; nrp: string; createdAt: string; next: string | null; done: number; total: number }

const KEY = "admin:records";
let running: Promise<Row[]> | null = null;

/** What the list looked like last time: shown instantly while the fresh list loads. */
export function cachedRows(): Row[] | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
}
export function clearRows() { localStorage.removeItem(KEY); }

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
