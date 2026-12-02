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
  const all = rows.data ?? [];
  const current = new Map(
    all.filter((r) => r.queue_status === "called" && r.instructor_id).map((r) => [r.instructor_id as string, r]),
  );

  // Sized in "u" = 1% of the screen width, capped by screen height, so it fills a 16:9 TV (and scales on others).
  return (
    <div className="batik-ground min-h-screen" style={{ ["--u" as string]: "min(1vw, 1.7778vh)" }}>
      <main className="mx-auto w-[calc(var(--u)*100)] px-[calc(var(--u)*3)] pb-[calc(var(--u)*2)]">
        <AutoRefresh seconds={5} />
        <div className="flex items-center justify-between">
          <h1 className="headline text-[calc(var(--u)*9)] leading-none">Sedang dilayani</h1>
          <div className="flex items-center gap-[calc(var(--u)*1.5)] rounded-[calc(var(--u)*1.6)] bg-surface p-[calc(var(--u)*1.2)]">
            <div className="w-[calc(var(--u)*9)] shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="headline max-w-[calc(var(--u)*13)] text-[calc(var(--u)*3)] leading-none">Scan untuk ambil nomor antrean</p>
          </div>
        </div>

        <div className="mt-[calc(var(--u)*1.5)] grid grid-cols-2 gap-[calc(var(--u)*3)]">
          {topicList.map((t) => {
            const desks = (instructors.data ?? []).filter((i) => i.topic_id === t.id);
            const waiting = all.filter((r) => r.topic_id === t.id && r.queue_status === "waiting").length;
            return (
              <section key={t.id}>
                <div className="flex items-end justify-between">
                  <h2 className="headline text-[calc(var(--u)*5.5)] leading-none">{t.name_id}</h2>
                  <p className="section-title text-[calc(var(--u)*1.5)]">
                    <span className="headline text-[calc(var(--u)*4)] tabular-nums">{waiting}</span> orang dalam antrean
                  </p>
                </div>
                <div className="mt-[calc(var(--u)*1)] space-y-[calc(var(--u)*1)]">
                  {desks.map((i) => {
                    const r = current.get(i.id);
                    return (
                      <div
                        key={i.id}
                        className={`flex items-center justify-between rounded-[calc(var(--u)*1.6)] px-[calc(var(--u)*2.2)] py-[calc(var(--u)*0.8)] ${r ? "panel" : "bg-surface"}`}
                      >
                        <div className={r ? "text-white" : "text-muted"}>
                          <p className="section-title text-[calc(var(--u)*2.2)] leading-tight">{i.desk?.trim() || "Meja"}</p>
                          <p className="text-[calc(var(--u)*1.7)] font-medium">{i.name}</p>
                        </div>
                        <p className="headline text-[calc(var(--u)*8)] leading-none tabular-nums">
                          {r ? queueLabel(t.name_en, r.queue_number) : <span className="text-muted">—</span>}
                        </p>
                      </div>
                    );
                  })}
                  {desks.length === 0 && <p className="text-muted">Belum ada instruktur.</p>}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
