import type { Metadata } from "next";
import * as QRCode from "qrcode";
import AutoRefresh from "@/components/AutoRefresh";
import { siteOrigin } from "@/lib/origin";
import { queueLabel } from "@/lib/queue";
import { adminDb } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sedang dilayani · HOI Week 2026", robots: { index: false } };

// Public "now serving" screen for a TV near the waiting area.
// One card per table/instructor with the number they are seeing, plus how many wait per topic. No names of applicants.
export default async function BoardPage() {
  const db = adminDb();
  const joinUrl = `${await siteOrigin()}/`;
  const [qr, topics, instructors, rows] = await Promise.all([
    QRCode.toString(joinUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1800ad", light: "#ffffff" } }),
    db.from("topics").select("id, name_en, name_id").eq("active", true).order("sort").order("name_en"),
    db.from("instructors").select("id, name, desk, topic_id").eq("active", true).order("desk").order("name"),
    db
      .from("applicants")
      .select("topic_id, queue_number, queue_status, instructor_id")
      .in("queue_status", ["waiting", "called"]),
  ]);
  const topicList = topics.data ?? [];
  const topicById = new Map(topicList.map((t) => [t.id, t]));
  const all = rows.data ?? [];
  const current = new Map(
    all.filter((r) => r.queue_status === "called" && r.instructor_id).map((r) => [r.instructor_id as string, r]),
  );

  return (
    <div className="batik-ground min-h-screen">
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <AutoRefresh seconds={5} />
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-between">
          <h1 className="headline text-center text-7xl sm:text-left sm:text-9xl">Sedang dilayani</h1>
          <div className="flex items-center gap-4 rounded-[24px] bg-surface p-4">
            <div className="w-32 shrink-0 sm:w-40" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="section-title max-w-[9rem] text-base leading-snug">Scan untuk ambil nomor antrean</p>
          </div>
        </div>

        {topicList.map((t) => {
          const desks = (instructors.data ?? []).filter((i) => i.topic_id === t.id);
          const waiting = all.filter((r) => r.topic_id === t.id && r.queue_status === "waiting").length;
          return (
            <section key={t.id} className="mt-8">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <h2 className="headline text-5xl">{t.name_id}</h2>
                <p className="section-title text-lg">
                  <span className="headline text-4xl tabular-nums">{waiting}</span> orang dalam antrean
                </p>
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {desks.map((i) => {
                  const r = current.get(i.id);
                  const topic = topicById.get(t.id)!;
                  return (
                    <div
                      key={i.id}
                      className={`rounded-[24px] px-5 py-4 ${r ? "panel" : "bg-surface"}`}
                    >
                      <p className={`section-title text-sm ${r ? "text-white/85" : "text-muted"}`}>
                        {i.desk?.trim() || "Meja"}
                      </p>
                      <p className={`text-lg font-medium ${r ? "text-white" : ""}`}>{i.name}</p>
                      <p className="headline mt-1 text-8xl tabular-nums">
                        {r ? queueLabel(topic.name_en, r.queue_number) : <span className="text-muted">—</span>}
                      </p>
                    </div>
                  );
                })}
                {desks.length === 0 && <p className="text-muted">Belum ada instruktur.</p>}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
