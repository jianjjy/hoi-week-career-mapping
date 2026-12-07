import Link from "next/link";
import { notFound } from "next/navigation";
import StaffNav from "@/components/StaffNav";
import { requireStaff } from "@/lib/auth";
import { adminDb, BUCKET } from "@/lib/supabase/admin";
import { educationGroup, educationLabel, lookingForLabel, workSummary } from "@/lib/options";
import { fmtDateTime } from "@/lib/time";
import { queueLabel, STATUS_LABEL, type QueueStatus } from "@/lib/queue";

export const dynamic = "force-dynamic";

export default async function ApplicantPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = adminDb();
  const { data: a } = await db.from("applicants").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();

  const [topic, instructor, cv, portfolio] = await Promise.all([
    db.from("topics").select("name_en").eq("id", a.topic_id).maybeSingle(),
    a.instructor_id ? db.from("instructors").select("name").eq("id", a.instructor_id).maybeSingle() : null,
    db.storage.from(BUCKET).createSignedUrl(a.cv_path, 60 * 60),
    a.portfolio_path ? db.storage.from(BUCKET).createSignedUrl(a.portfolio_path, 60 * 60) : null,
  ]);
  const cvUrl = cv.data?.signedUrl;
  const portfolioFileUrl = portfolio?.data?.signedUrl;

  const school = educationGroup(a.education) === "school";
  const studying = a.work_status === "studying" || a.work_status === "study_work";
  const work = workSummary(a);
  const info: [string, React.ReactNode][] = [
    ["Email", <a key="e" href={`mailto:${a.email}`} className="text-accent hover:underline">{a.email}</a>],
    ["WhatsApp", <a key="w" href={`https://wa.me/${String(a.phone).replace(/\D/g, "").replace(/^0/, "62")}`} target="_blank" rel="noreferrer" className="text-accent hover:underline">{a.phone}</a>],
    ["Pendidikan", educationLabel(a.education)],
    [school ? "Sekolah" : "Kampus", a.institution],
    ...(a.major ? [["Jurusan", a.major] as [string, React.ReactNode]] : []),
    [school ? "Kelas" : a.work_status ? (studying ? "Semester" : "Tahun lulus") : "Tahun / semester", a.study_year],
    ...(work ? [["Kegiatan", work] as [string, React.ReactNode]] : []),
    ["Ingin membahas", a.concern_other ? `${lookingForLabel(a.looking_for)}: ${a.concern_other}` : lookingForLabel(a.looking_for)],
    ["LinkedIn", a.linkedin_url ? <ExternalLink key="l" href={a.linkedin_url} /> : "—"],
    ["Topic", topic.data?.name_en ?? "—"],
    ["Queue number", queueLabel(topic.data?.name_en, a.queue_number, a.visit_kind)],
    ["Status", a.queue_status ? STATUS_LABEL[a.queue_status as QueueStatus] : "—"],
    ["Instructor", instructor?.data?.name ?? "—"],
    ["Joined", `${fmtDateTime(a.joined_at ?? a.created_at)} WIB`],
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <StaffNav viewer={viewer} active={viewer.instructor ? "schedule" : "all"} />
      <Link href="/instructor" className="text-sm text-muted hover:text-ink">
        ← Back
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{a.full_name}</h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-6">
          <section className="card">
            <dl className="grid gap-3 text-sm">
              {info.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[9rem_1fr] gap-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="min-w-0 break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          <TextBlock title="Career goals" text={a.career_goals} />
          <TextBlock title="Skills" text={a.skills} />
          {a.motivation && <TextBlock title="Motivation" text={a.motivation} />}
          <section className="card">
            <h2 className="section-title">Portfolio</h2>
            <div className="mt-2 space-y-2 text-sm">
              {a.portfolio_url && (
                <p>
                  Link: <ExternalLink href={a.portfolio_url} />
                </p>
              )}
              {portfolioFileUrl && (
                <p>
                  <a href={portfolioFileUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                    Open portfolio PDF ↗
                  </a>
                </p>
              )}
            </div>
          </section>
        </div>

        <section className="card flex flex-col p-0 sm:p-0">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="font-semibold">CV</h2>
            {cvUrl && (
              <a href={cvUrl} target="_blank" rel="noreferrer" className="text-sm text-accent hover:underline">
                Open in new tab ↗
              </a>
            )}
          </div>
          {cvUrl ? (
            <iframe src={cvUrl} title={`CV of ${a.full_name}`} className="h-[75vh] w-full rounded-b-2xl" />
          ) : (
            <p className="p-5 text-muted">The CV file could not be loaded.</p>
          )}
        </section>
      </div>

      {portfolioFileUrl && (
        <section className="card mt-6 p-0 sm:p-0">
          <h2 className="border-b border-line px-5 py-3 font-semibold">Portfolio PDF</h2>
          <iframe src={portfolioFileUrl} title={`Portfolio of ${a.full_name}`} className="h-[85vh] w-full rounded-b-2xl" />
        </section>
      )}
    </main>
  );
}

function TextBlock({ title, text }: { title: string; text: string }) {
  return (
    <section className="card">
      <h2 className="section-title">{title}</h2>
      <p className="mt-2 whitespace-pre-wrap text-sm">{text}</p>
    </section>
  );
}

function ExternalLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="break-all text-accent hover:underline">
      {href}
    </a>
  );
}
