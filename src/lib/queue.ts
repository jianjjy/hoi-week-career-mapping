// Queue numbers are shown with the topic's first letter, e.g. "A-007" for Animation.
export function queueLabel(topicNameEn: string | null | undefined, n: number | null | undefined) {
  if (n == null) return "—";
  const prefix = (topicNameEn ?? "").trim().charAt(0).toUpperCase();
  return `${prefix ? prefix + "-" : ""}${String(n).padStart(3, "0")}`;
}

export type QueueStatus = "waiting" | "called" | "done" | "no_show";

export const STATUS_LABEL: Record<QueueStatus, string> = {
  waiting: "Menunggu",
  called: "Dipanggil",
  done: "Selesai",
  no_show: "Tidak datang",
};
