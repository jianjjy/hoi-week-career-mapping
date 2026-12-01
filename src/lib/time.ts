// The event runs in Jakarta time (UTC+7, no daylight saving).
export const TZ = "Asia/Jakarta";
const OFFSET = "+07:00";

export function fmtDate(iso: string, lang: "en" | "id" = "en") {
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

export function fmtTime(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function fmtDateTime(iso: string, lang: "en" | "id" = "en") {
  return `${fmtDate(iso, lang)}, ${fmtTime(iso)}`;
}

/** YYYY-MM-DD in Jakarta time, for grouping. */
export function dateKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
}

/** "2026-12-15" + "09:00" (Jakarta) -> ISO string in UTC. */
export function jakartaToISO(date: string, time: string) {
  const d = new Date(`${date}T${time}:00${OFFSET}`);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date or time");
  return d.toISOString();
}

/** ISO -> "YYYY-MM-DDTHH:MM" in Jakarta, for <input type="datetime-local">. */
export function isoToLocalInput(iso: string | null) {
  if (!iso) return "";
  const t = fmtTime(iso);
  return `${dateKey(iso)}T${t}`;
}

/** Value of <input type="datetime-local"> (Jakarta) -> ISO. */
export function localInputToISO(value: string) {
  const [date, time] = value.split("T");
  return jakartaToISO(date, time.slice(0, 5));
}

export function groupByDate<T>(items: T[], getIso: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = dateKey(getIso(item));
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()];
}
