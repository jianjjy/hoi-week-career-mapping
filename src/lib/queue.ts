export type VisitKind = "walk_in" | "scheduled";

// Walk-in and scheduled people get their own number sequence, so the label carries the type:
// "W" = walk-in, "T" = Terjadwal, then the topic's first letter, e.g. "WA-007" / "TA-101" for Animation.
// Scheduled numbers come from the slot (day * 100 + its place by time), see migration 0007.
export function queueLabel(
  topicNameEn: string | null | undefined,
  n: number | null | undefined,
  kind: VisitKind | string | null | undefined = "walk_in",
) {
  if (n == null) return "—";
  const type = kind === "scheduled" ? "T" : "W";
  const topic = (topicNameEn ?? "").trim().charAt(0).toUpperCase();
  return `${type}${topic}-${String(n).padStart(3, "0")}`;
}

export type QueueStatus = "waiting" | "called" | "done" | "no_show";

export const STATUS_LABEL: Record<QueueStatus, string> = {
  waiting: "Menunggu",
  called: "Dipanggil",
  done: "Selesai",
  no_show: "Tidak datang",
};
