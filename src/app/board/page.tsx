import type { Metadata } from "next";
import AutoRefresh from "@/components/AutoRefresh";
import { queueLabel } from "@/lib/queue";
import { adminDb } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sedang dilayani · HOI Week 2026", robots: { index: false } };

// Public "now serving" screen for a TV near the waiting area. Shows numbers only, no names.
export default async function BoardPage() {
  const db = adminDb();
  const [topics, instructors, rows] = await Promise.all([
    db.from("topics").select("id, name_en, name_id").eq("active", true).order("sort").order("name_en"),
    db.from("instructors").select("id, name, desk"),
    db
      .from("applicants")
      .select("topic_id, queue_number, queue_status, instructor_id, called_at")
      .in("queue_status", ["waiting", "called"])
      .order("queue_number"),
  ]);
  const place = new Map((instructors.data ?? []).map((i) => [i.id, i.desk?.trim() || i.name]));
  const all = rows.data ?? [];

  return (
    <div className="batik-ground min-h-screen">
    <main className="mx-auto w-full max-w-6xl px-4 py-6">
      <AutoRefresh seconds={5} />
      <h1 className="headline text-center text-7xl sm:text-9xl">Sedang dilayani</h1>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {(topics.data ?? []).map((t) => {
          const called = all
            .filter((r) => r.topic_id === t.id && r.queue_status === "called")
            .sort((a, b) => Date.parse(b.called_at ?? "") - Date.parse(a.called_at ?? ""));
          const waiting = all.filter((r) => r.topic_id === t.id && r.queue_status === "waiting");
          return (
            <section key={t.id} className="card">
              <h2 className="headline text-5xl">{t.name_id}</h2>
              <ul className="mt-4 space-y-3">
                {called.map((r) => (
                  <li key={r.queue_number} className="panel flex items-center justify-between px-5 py-4 sm:px-6 sm:py-4">
                    <span className="headline text-7xl tabular-nums">{queueLabel(t.name_en, r.queue_number)}</span>
                    <span className="text-right text-xl font-medium">→ {place.get(r.instructor_id ?? "") ?? ""}</span>
                  </li>
                ))}
                {called.length === 0 && <li className="rounded-[24px] bg-canvas px-5 py-4 text-xl text-muted">—</li>}
              </ul>
              <p className="section-title mt-5 text-sm text-muted">Berikutnya</p>
              <p className="headline mt-1 text-5xl tabular-nums">
                {waiting.length
                  ? waiting
                      .slice(0, 5)
                      .map((r) => queueLabel(t.name_en, r.queue_number))
                      .join("  ")
                  : "—"}
              </p>
              <p className="mt-2 text-muted">
                {waiting.length} orang menunggu
              </p>
            </section>
          );
        })}
      </div>
    </main>
    </div>
  );
}
