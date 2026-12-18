const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}
/** 2026-12-08 -> 8-Dec-26 (as in the original sheet) */
export function fmtShort(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${d}-${MON[m - 1]}-${String(y).slice(2)}`;
}
/** 2026-10-12 -> 12 October 2026 */
export function fmtLong(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${String(d).padStart(2, "0")} ${MONTH_FULL[m - 1]} ${y}`;
}
/** 2026-11-11 -> 11-11-2026 */
export function fmtDmy(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${String(d).padStart(2, "0")}-${String(m).padStart(2, "0")}-${y}`;
}
export function daysBetween(a: string, b: string): number {
  const pa = parts(a), pb = parts(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
/** Jumlah hari on the ST: the difference between the two dates (the sample sheet
 *  shows 8 Dec -> 7 Jan as "30 HARI"), never less than 1. */
export function jumlahHari(berangkat: string, kembali: string): number {
  return Math.max(daysBetween(berangkat, kembali), 1);
}
export function fmtNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
export function todayJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

const DAY_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MON_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** 2026-12-08T08:30:00Z -> "Sel 8 Des, 15.30 WIB" (Jakarta time) */
export function fmtWhen(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000); // read the UTC fields of a Jakarta-shifted date
  const hh = String(d.getUTCHours()).padStart(2, "0"), mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${DAY_ID[d.getUTCDay()]} ${d.getUTCDate()} ${MON_ID[d.getUTCMonth()]}, ${hh}.${mm} WIB`;
}
