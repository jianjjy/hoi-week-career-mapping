import type { Metadata } from "next";
import * as QRCode from "qrcode";
import AutoRefresh from "@/components/AutoRefresh";
import { siteOrigin } from "@/lib/origin";
import { queueLabel } from "@/lib/queue";
import { adminDb } from "@/lib/supabase/admin";
import Link from "next/link";
import { dayShortLabel, defaultEventDay, KIND_LABEL, slotState, timeRange, type Day, type Slot } from "@/lib/slots";
import { TABLE_NUMBERS, tableName, type TableRow } from "@/lib/tables";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sedang dilayani · HOI Week 2026", robots: { index: false } };

/** How many scheduled sessions each table card lists (the one going on now first, then the next ones). */
const SESSIONS_SHOWN = 3;

// Public screen for a TV near the waiting area: one card per physical table (Meja 1-4) with the instructor,
// the number they are seeing, and their next scheduled sessions; walk-in queue length per topic at the bottom.
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const sp = await searchParams;
  const db = adminDb();
  const joinUrl = `${await siteOrigin()}/`;
  const [qr, topics, instructors, rows, slotsRes, settings, tablesRes, bookingsRes] = await Promise.all([
    QRCode.toString(joinUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1800ad", light: "#ffffff" } }),
    db.from("topics").select("id, name_en, name_id").eq("active", true).order("sort").order("name_en"),
    db.from("instructors").select("id, name, topic_id").eq("active", true).order("name"),
    db
      .from("applicants")
      .select("topic_id, queue_number, queue_status, instructor_id, visit_kind")
      .in("queue_status", ["waiting", "called"]),
    db.from("instructor_slots").select("id, instructor_id, day, start_time, end_time, kind").order("start_time"),
    db.from("settings").select("day1_date, day2_date").eq("id", 1).single(),
    db.from("event_tables").select("day, table_no, instructor_id"),
    db.from("applicants").select("slot_id, full_name").not("slot_id", "is", null),
  ]);
  const days = { day1_date: settings.data?.day1_date ?? null, day2_date: settings.data?.day2_date ?? null };
  const now = new Date();
  // Which event day to show: ?day=1|2, otherwise today (or the next day still to come).
  const day: Day = sp.day === "1" ? 1 : sp.day === "2" ? 2 : defaultEventDay(days, now);

  const instructorList = instructors.data ?? [];
  const topicList = topics.data ?? [];
  const daySlots = ((slotsRes.data ?? []) as Slot[]).filter((x) => x.day === day);
  const bookedBy = new Map((bookingsRes.data ?? []).map((b) => [b.slot_id as string, String(b.full_name ?? "")]));

  // Who sits where. If the admin has not picked anyone for this day yet, fill the tables in order
  // with the instructors who have slots that day, so the board is never empty.
  const assigned = ((tablesRes.data ?? []) as TableRow[]).filter((r) => r.day === day && r.instructor_id);
  const seat = new Map<number, string>(assigned.map((r) => [r.table_no, r.instructor_id as string]));
  if (seat.size === 0) {
    const working = instructorList.filter((i) => daySlots.some((x) => x.instructor_id === i.id));
    working.slice(0, TABLE_NUMBERS.length).forEach((i, k) => seat.set(TABLE_NUMBERS[k], i.id));
  }

  const all = rows.data ?? [];
  const current = new Map(
    all.filter((r) => r.queue_status === "called" && r.instructor_id).map((r) => [r.instructor_id as string, r]),
  );
  const seated = [...seat.values()].map((id) => instructorList.find((i) => i.id === id)).filter((i) => !!i);
  // Footer: walk-in line per topic that has someone at a table today.
  const footerTopics = topicList.filter((t) => seated.some((i) => i.topic_id === t.id));

  // Sized in "u" = 1% of the screen width, capped by screen height, so it fills a 16:9 TV (and scales on others).
  return (
    <div className="batik-ground min-h-screen" style={{ ["--u" as string]: "min(1vw, 1.7778vh)" }}>
      <main className="mx-auto w-[calc(var(--u)*100)] px-[calc(var(--u)*3)] pb-[calc(var(--u)*2)]">
        <AutoRefresh seconds={5} />
        <div className="flex items-center justify-between">
          <h1 className="headline text-[calc(var(--u)*5.5)] leading-none">Sedang dilayani</h1>
          <nav className="flex flex-col gap-[calc(var(--u)*0.8)]" aria-label="Pilih hari">
            {([1, 2] as const).map((d) => (
              <Link
                key={d}
                href={`/board?day=${d}`}
                className={`rounded-full px-[calc(var(--u)*1.6)] py-[calc(var(--u)*0.5)] text-center text-[calc(var(--u)*1.3)] font-bold uppercase tracking-wider ${
                  d === day ? "bg-accent text-white" : "bg-surface text-accent"
                }`}
              >
                {dayShortLabel(d, days)}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-[calc(var(--u)*1.2)] rounded-[calc(var(--u)*1.6)] bg-surface p-[calc(var(--u)*1)]">
            <div className="w-[calc(var(--u)*6)] shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="headline max-w-[calc(var(--u)*11)] text-[calc(var(--u)*2)] leading-none">Scan untuk ambil nomor antrean</p>
          </div>
        </div>

        <div className="mt-[calc(var(--u)*1.2)] grid grid-cols-4 gap-[calc(var(--u)*1.5)]">
          {TABLE_NUMBERS.map((n) => {
            const inst = instructorList.find((i) => i.id === seat.get(n));
            if (!inst) {
              return (
                <section key={n} className="flex flex-col rounded-[calc(var(--u)*1.6)] bg-surface/70 p-[calc(var(--u)*1.5)] text-muted">
                  <h2 className="headline text-[calc(var(--u)*3.2)] leading-none">{tableName(n)}</h2>
                  <p className="mt-[calc(var(--u)*1)] text-[calc(var(--u)*1.5)]">Kosong</p>
                </section>
              );
            }
            const topic = topicList.find((t) => t.id === inst.topic_id);
            const r = current.get(inst.id);
            const mine = daySlots.filter((x) => x.instructor_id === inst.id);
            const mode = mine.find((x) => slotState(x, days, now) === "now")?.kind;
            // Scheduled sessions still to come (the one going on now first). Before the event day: the first ones.
            const sessions = mine
              .filter((x) => x.kind === "scheduled")
              .filter((x) => {
                const st = slotState(x, days, now);
                return st === "now" || st === "upcoming" || st === "other";
              })
              .slice(0, SESSIONS_SHOWN);
            return (
              <section key={n} className="flex flex-col overflow-hidden rounded-[calc(var(--u)*1.6)] bg-surface">
                <div className="panel px-[calc(var(--u)*1.5)] py-[calc(var(--u)*1)] text-white">
                  <div className="flex items-baseline justify-between gap-[calc(var(--u)*1)]">
                    <h2 className="headline text-[calc(var(--u)*3.2)] leading-none">{tableName(n)}</h2>
                    {topic && (
                      <span className="rounded-full bg-white/20 px-[calc(var(--u)*0.9)] text-[calc(var(--u)*1.1)] font-bold uppercase tracking-wider">
                        {topic.name_id}
                      </span>
                    )}
                  </div>
                  <p className="mt-[calc(var(--u)*0.3)] truncate text-[calc(var(--u)*1.8)] font-semibold">{inst.name}</p>
                </div>

                <div className="px-[calc(var(--u)*1.5)] pt-[calc(var(--u)*1)]">
                  <p className="section-title text-[calc(var(--u)*1.2)] leading-tight">
                    {r ? `Dilayani · ${KIND_LABEL[r.visit_kind === "scheduled" ? "scheduled" : "walk_in"]}` : "Walk-in"}
                  </p>
                  <p className="headline mt-[calc(var(--u)*0.3)] text-[calc(var(--u)*4.5)] leading-none tabular-nums">
                    {r ? queueLabel(topic?.name_en, r.queue_number, r.visit_kind) : <span className="text-muted">—</span>}
                  </p>
                  {mode === "scheduled" && !r && (
                    <p className="mt-[calc(var(--u)*0.3)] truncate text-[calc(var(--u)*1.1)] font-semibold text-muted">
                      Hanya yang sudah booking
                    </p>
                  )}
                </div>

                <div className="mt-[calc(var(--u)*1)] flex-1 border-t border-line px-[calc(var(--u)*1.5)] py-[calc(var(--u)*0.8)]">
                  <p className="section-title text-[calc(var(--u)*1.2)] leading-tight">Sesi terjadwal</p>
                  <ul className="mt-[calc(var(--u)*0.5)] space-y-[calc(var(--u)*0.4)]">
                    {sessions.map((x) => {
                      const isNow = slotState(x, days, now) === "now";
                      const who = bookedBy.get(x.id);
                      return (
                        <li
                          key={x.id}
                          className={`rounded-[calc(var(--u)*0.8)] px-[calc(var(--u)*0.8)] py-[calc(var(--u)*0.3)] ${isNow ? "bg-accent text-white" : "bg-accent-soft"}`}
                        >
                          <p className={`text-[calc(var(--u)*1.1)] font-bold tabular-nums ${isNow ? "" : "text-accent"}`}>
                            {timeRange(x)}
                            {isNow && " · sekarang"}
                          </p>
                          <p className={`truncate text-[calc(var(--u)*1.4)] font-semibold ${who ? "" : "opacity-60"}`}>
                            {who || "Belum ada booking"}
                          </p>
                        </li>
                      );
                    })}
                    {sessions.length === 0 && (
                      <li className="text-[calc(var(--u)*1.3)] text-muted">Tidak ada sesi terjadwal lagi.</li>
                    )}
                  </ul>
                </div>
              </section>
            );
          })}
        </div>

        <footer className="mt-[calc(var(--u)*1.2)] flex flex-wrap items-center gap-x-[calc(var(--u)*3)] gap-y-[calc(var(--u)*0.5)] rounded-[calc(var(--u)*1.6)] bg-surface px-[calc(var(--u)*2)] py-[calc(var(--u)*0.8)]">
          <p className="section-title text-[calc(var(--u)*1.4)]">Antrean walk-in</p>
          {footerTopics.map((t) => {
            const waiting = all.filter((x) => x.topic_id === t.id && x.queue_status === "waiting" && x.visit_kind === "walk_in").length;
            return (
              <p key={t.id} className="flex items-baseline gap-[calc(var(--u)*0.8)]">
                <span className="text-[calc(var(--u)*1.8)] font-semibold">{t.name_id}</span>
                <span className="headline text-[calc(var(--u)*2.6)] leading-none tabular-nums">{waiting}</span>
                <span className="text-[calc(var(--u)*1.3)] text-muted">menunggu</span>
              </p>
            );
          })}
          {footerTopics.length === 0 && <p className="text-[calc(var(--u)*1.4)] text-muted">Belum ada instruktur hari ini.</p>}
        </footer>
      </main>
    </div>
  );
}
