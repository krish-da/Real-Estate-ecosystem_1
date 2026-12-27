/** All calendar display/entry is Asia/Kolkata (IST, UTC+05:30, no DST).
 * Instants are stored as ISO UTC strings; these helpers convert explicitly. */
export const TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 3600_000;
/** Shift an instant so UTC getters read IST wall-clock values. */
const ist = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS);
export function istDateKey(iso: string | Date): string {
  const d = ist(typeof iso === "string" ? new Date(iso) : iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
export function istParts(iso: string) {
  const d = ist(new Date(iso));
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay(),
    hh: d.getUTCHours(), mm: d.getUTCMinutes() };
}
/** "2026-12-22" + "11:00" IST -> ISO UTC instant. */
export function istToIso(dateKey: string, hhmm: string): string {
  return new Date(`${dateKey}T${hhmm}:00+05:30`).toISOString();
}
/** ISO instant -> value for <input type="datetime-local"> read as IST wall clock. */
export function isoToIstInput(iso: string): string {
  const d = ist(new Date(iso));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
export function istInputToIso(v: string): string { return new Date(`${v}:00+05:30`).toISOString(); }
export function addDaysKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** Monday of the IST week containing dateKey. */
export function weekStartKey(dateKey: string): string {
  const dow = new Date(`${dateKey}T00:00:00Z`).getUTCDay(); // 0 Sun
  return addDaysKey(dateKey, -((dow + 6) % 7));
}
export function fmtIst(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, weekday: "short", day: "numeric",
    month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)) + " IST";
}
export function fmtTimeIst(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
}
export function fmtDayKey(dateKey: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" })
    .format(new Date(`${dateKey}T00:00:00Z`));
}
export const todayIstKey = () => istDateKey(new Date());
