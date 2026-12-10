"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createUploadTargets, fetchOpenSlots, submitRegistration } from "@/app/actions/register";
import { dict, type ErrorCode, type Lang } from "@/lib/i18n";
import { CV_MAX, PORTFOLIO_MAX } from "@/lib/limits";
import { browserStorage } from "@/lib/supabase/browser";
import { BUCKET_NAME } from "@/lib/bucket";
import { CONCERNS, EDUCATION, GRADUATED, SCHOOL_CLASSES, WORK_STATUS, educationGroup, workStatus } from "@/lib/options";
import { fmtDateTime } from "@/lib/time";
import type { OpenSlot } from "@/lib/open-slots";
import { dayLabel, type Day, type EventDays } from "@/lib/slots";

type Visit = "walk_in" | "scheduled";

export type PublicTopic = { id: string; name_en: string; name_id: string; choose_mentor: boolean };

type Props = {
  topics: PublicTopic[];
  deadline: string | null;
  closed: boolean;
  /** Scheduled times still free, per topic (instructors stay hidden). */
  openSlots: OpenSlot[];
  days: EventDays;
  /** Event days each topic has instructors on (empty until a schedule exists). */
  topicDays: Record<string, Day[]>;
  defaultDay: Day;
  /** Which choice is selected first: "/" opens walk-in, "/jadwal" opens booking a time. Applicants can switch on the page. */
  mode: Visit;
};

const empty = {
  fullName: "",
  email: "",
  phone: "",
  education: "",
  lookingFor: "",
  concernOther: "",
  institution: "",
  major: "",
  studyYear: "",
  workStatus: "",
  currentJob: "",
  linkedinUrl: "",
  careerGoals: "",
  skills: "",
  portfolioUrl: "",
};

const fileKey = (f: File | null) => (f ? `${f.name}:${f.size}:${f.lastModified}` : "");

export default function RegistrationForm({ topics, deadline, closed, openSlots, days, topicDays, defaultDay, mode: initialMode }: Props) {
  // The applicant side is Indonesian only.
  const lang: Lang = "id";
  const t = dict[lang];

  const [fields, setFields] = useState(empty);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setFields((f) => ({ ...f, [k]: e.target.value }));
  // Education level decides which study/work questions appear.
  const eduGroup = educationGroup(fields.education);
  const schoolGraduated = eduGroup === "school" && fields.studyYear === GRADUATED;
  const askWork = eduGroup === "uni" || schoolGraduated;
  const work = workStatus(fields.workStatus);
  const workOptions = eduGroup === "uni" ? WORK_STATUS : WORK_STATUS.filter((w) => !w.studying);
  const pickEducation = (e: React.ChangeEvent<HTMLSelectElement>) =>
    setFields((f) => ({ ...f, education: e.target.value, studyYear: "", workStatus: "", currentJob: "", major: "" }));

  const router = useRouter();
  const [topicId, setTopicId] = useState("");
  // One link for both: the applicant picks walk-in or a scheduled time at the top of the form.
  const [mode, setMode] = useState<Visit>(initialMode);
  const visit = mode;
  const [slotKey, setSlotKey] = useState(""); // "day|HH:MM"
  const [slots, setSlots] = useState(openSlots);
  const [eventDays, setEventDays] = useState(days);
  // Walk-in: the applicant says which day they come, and only topics with instructors that day are offered.
  const [walkDay, setWalkDay] = useState<Day>(defaultDay);
  const hasSchedule = Object.keys(topicDays).length > 0;
  const shownTopics =
    mode === "walk_in" && hasSchedule ? topics.filter((x) => (topicDays[x.id] ?? []).includes(walkDay)) : topics;
  // Topics with "applicants pick their mentor" on: booking first picks a mentor ("" = whoever is free).
  const [mentorId, setMentorId] = useState("");
  const chooseMentor = mode === "scheduled" && !!topics.find((x) => x.id === topicId)?.choose_mentor;
  const allTopicSlots = slots.filter((x) => x.topicId === topicId);
  const mentors = [...new Map(allTopicSlots.flatMap((x) => x.mentors).map((m) => [m.id, m])).values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const topicSlots = chooseMentor && mentorId ? allTopicSlots.filter((x) => x.mentors.some((m) => m.id === mentorId)) : allTopicSlots;
  const switchMode = (next: Visit) => {
    if (next === mode) return;
    setMode(next);
    setTopicId("");
    setSlotKey("");
    setMentorId("");
    setError(null);
    // Keep the address in step, so a refresh or a shared link opens the same choice.
    try {
      window.history.replaceState(null, "", next === "scheduled" ? "/jadwal" : "/");
    } catch {}
  };
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [portfolioFile, setPortfolioFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<"idle" | "uploading" | "submitting">("idle");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [uploaded, setUploaded] = useState<{ folder: string; key: string } | null>(null);
  // A ticket this phone already has (saved after joining), so a second scan leads back to it.
  const [savedTicket, setSavedTicket] = useState<string | null>(null);
  useEffect(() => {
    try {
      setSavedTicket(localStorage.getItem("ticket"));
    } catch {}
  }, []);

  const pickFile = (kind: "cv" | "portfolio") => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (file && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("PDF_ONLY");
      e.target.value = "";
      return;
    }
    if (file && kind === "cv" && file.size > CV_MAX) {
      setError("CV_TOO_BIG");
      e.target.value = "";
      return;
    }
    if (file && kind === "portfolio" && file.size > PORTFOLIO_MAX) {
      setError("PORTFOLIO_TOO_BIG");
      e.target.value = "";
      return;
    }
    if (kind === "cv") setCvFile(file);
    else setPortfolioFile(file);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fields.lookingFor || (fields.lookingFor === "other" && !fields.concernOther.trim())) return setError("REQUIRED");
    if (!topicId) return setError("INVALID_TOPIC");
    if (visit === "scheduled" && !slotKey) return setError("SLOT_MISSING");
    if (!cvFile) return setError("CV_MISSING");
    if (!portfolioFile && !fields.portfolioUrl.trim()) return setError("PORTFOLIO_MISSING");
    if (!consent) return setError("CONSENT");

    try {
      // Upload once; if only the time slot was taken, a retry reuses the same files.
      let folder = uploaded?.folder;
      const key = `${fileKey(cvFile)}|${fileKey(portfolioFile)}`;
      if (!folder || uploaded?.key !== key) {
        setStatus("uploading");
        const targets = await createUploadTargets(!!portfolioFile);
        if ("error" in targets) {
          setStatus("idle");
          return setError(targets.error);
        }
        const storage = browserStorage().from(BUCKET_NAME);
        const up1 = await storage.uploadToSignedUrl(targets.cv.path, targets.cv.token, cvFile, {
          contentType: "application/pdf",
        });
        if (up1.error) throw up1.error;
        if (portfolioFile && targets.portfolio) {
          const up2 = await storage.uploadToSignedUrl(targets.portfolio.path, targets.portfolio.token, portfolioFile, {
            contentType: "application/pdf",
          });
          if (up2.error) throw up2.error;
        }
        folder = targets.folder;
        setUploaded({ folder, key });
      }

      setStatus("submitting");
      const result = await submitRegistration({
        ...fields,
        topicId,
        folder,
        hasPortfolioFile: !!portfolioFile,
        consent,
        language: lang,
        visit,
        slotDay: Number(slotKey.split("|")[0]) || 0,
        slotStart: slotKey.split("|")[1] ?? "",
        instructorId: chooseMentor ? mentorId : "",
      });
      if (result.ok) {
        try {
          localStorage.setItem("ticket", result.token);
        } catch {}
        router.push(`/ticket/${result.token}`);
      } else {
        setStatus("idle");
        setError(result.error);
        if (result.error === "SLOT_TAKEN") {
          // Someone else got that time: show what is still free.
          setSlotKey("");
          try {
            const fresh = await fetchOpenSlots();
            setSlots(fresh.slots);
            setEventDays(fresh.days);
          } catch {}
        }
      }
    } catch (err) {
      console.error(err);
      setStatus("idle");
      setError("UPLOAD");
    }
  };

  const ticketBanner = savedTicket && (
    <a
      href={`/ticket/${savedTicket}`}
      className="panel mb-6 flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5 sm:py-4"
    >
      <span>{t.haveTicket}</span>
      <span className="font-bold">{t.viewTicket} →</span>
    </a>
  );

  if (closed) {
    return (
      <Shell title={t.title}>
        {ticketBanner}
        <div className="card text-center">
          <h2 className="text-xl font-semibold">{t.closedTitle}</h2>
          <p className="mt-2 text-muted">{t.closedBody}</p>
        </div>
      </Shell>
    );
  }

  const busy = status !== "idle";

  return (
    <Shell title={mode === "scheduled" ? t.titleScheduled : t.title}>
      {ticketBanner}
      <p className="text-muted">{mode === "scheduled" ? t.introScheduled : t.intro}</p>
      {deadline && (
        <p className="mt-2 text-sm text-muted">
          {t.deadline}: <span className="font-medium text-ink">{fmtDateTime(deadline, lang)} WIB</span>
        </p>
      )}

      <form onSubmit={onSubmit} className="mt-8 space-y-6" noValidate>
        <section className="card space-y-4">
          <fieldset>
            <legend className="section-title">{t.pickVisit}</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(["walk_in", "scheduled"] as const).map((v) => (
                <label
                  key={v}
                  className={`flex cursor-pointer gap-3 rounded-[10px] border-2 p-4 transition ${
                    mode === v ? "border-accent bg-accent-soft" : "border-line hover:border-muted"
                  }`}
                >
                  <input
                    type="radio"
                    name="visit"
                    value={v}
                    checked={mode === v}
                    onChange={() => switchMode(v)}
                    className="mt-1 accent-[var(--accent)]"
                  />
                  <span>
                    <span className="block text-lg font-bold">{v === "scheduled" ? t.visitScheduled : t.visitWalkIn}</span>
                    <span className="mt-1 block text-sm text-muted">
                      {v === "scheduled" ? t.visitScheduledHint : t.visitWalkInHint}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="card space-y-4">
          <h2 className="section-title">{t.sectionProfile}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.fullName} required>
              <input className="input" value={fields.fullName} onChange={set("fullName")} required autoComplete="name" />
            </Field>
            <Field label={t.email} required hint={t.emailHint}>
              <input className="input" type="email" value={fields.email} onChange={set("email")} required autoComplete="email" />
            </Field>
            <Field label={t.phone} required>
              <input className="input" type="tel" value={fields.phone} onChange={set("phone")} required autoComplete="tel" />
            </Field>
            <Field label={t.education} required>
              <select className="input" value={fields.education} onChange={pickEducation} required>
                <option value="" disabled>
                  {t.choose}
                </option>
                {EDUCATION.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o[lang]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {eduGroup === "school" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.schoolName} required>
                <input className="input" value={fields.institution} onChange={set("institution")} placeholder={t.schoolNamePh} required />
              </Field>
              <Field label={t.schoolClass} required>
                <select className="input" value={fields.studyYear} onChange={set("studyYear")} required>
                  <option value="" disabled>
                    {t.choose}
                  </option>
                  {[...(SCHOOL_CLASSES[fields.education] ?? []), GRADUATED].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              {fields.education === "SMA" && (
                <Field label={t.schoolMajor}>
                  <input className="input" value={fields.major} onChange={set("major")} placeholder={t.schoolMajorPh} />
                </Field>
              )}
            </div>
          )}
          {eduGroup === "uni" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.uniName} required>
                <input className="input" value={fields.institution} onChange={set("institution")} required />
              </Field>
              <Field label={t.uniMajor} required>
                <input className="input" value={fields.major} onChange={set("major")} required />
              </Field>
            </div>
          )}
          {askWork && (
            <fieldset>
              <legend className="label">
                {t.workStatus} <span className="text-accent">*</span>
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {workOptions.map((o) => (
                  <Choice
                    key={o.code}
                    name="workStatus"
                    value={o.code}
                    checked={fields.workStatus === o.code}
                    onChange={set("workStatus")}
                    label={o[lang]}
                  />
                ))}
              </div>
            </fieldset>
          )}
          {askWork && work && (
            <div className="grid gap-4 sm:grid-cols-2">
              {eduGroup === "uni" && (
                <Field label={work.studying ? t.semester : t.gradYear} required>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={fields.studyYear}
                    onChange={set("studyYear")}
                    placeholder={work.studying ? t.semesterPh : t.gradYearPh}
                    required
                  />
                </Field>
              )}
              {work.working && (
                <Field label={t.currentJob}>
                  <input className="input" value={fields.currentJob} onChange={set("currentJob")} placeholder={t.currentJobPh} />
                </Field>
              )}
            </div>
          )}
          <Field label={t.linkedin}>
            <input className="input" type="url" value={fields.linkedinUrl} onChange={set("linkedinUrl")} placeholder="https://linkedin.com/in/…" />
          </Field>
          <Field label={t.careerGoals} required>
            <textarea className="input min-h-24" value={fields.careerGoals} onChange={set("careerGoals")} placeholder={t.careerGoalsPh} required />
          </Field>
          <Field label={t.skills} required>
            <textarea className="input min-h-20" value={fields.skills} onChange={set("skills")} placeholder={t.skillsPh} required />
          </Field>
        </section>

        <section className="card space-y-4">
          <fieldset>
            <legend className="section-title">
              {t.lookingFor} <span className="text-accent">*</span>
            </legend>
            <p className="mt-1 text-sm text-muted">{t.lookingForHint}</p>
            {CONCERNS.map((g) => (
              <div key={g.group} className="mt-4">
                {g.items.length > 1 && <p className="label text-muted">{g.group}</p>}
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {g.items.map((o) => (
                    <Choice
                      key={o.code}
                      name="lookingFor"
                      value={o.code}
                      checked={fields.lookingFor === o.code}
                      onChange={set("lookingFor")}
                      label={o[lang]}
                    />
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
          {fields.lookingFor === "other" && (
            <Field label={t.concernOther} required>
              <input className="input" value={fields.concernOther} onChange={set("concernOther")} maxLength={300} required />
            </Field>
          )}
        </section>

        <section className="card space-y-4">
          <h2 className="section-title">{t.sectionTopic}</h2>
          {mode === "walk_in" && hasSchedule && (
            <fieldset>
              <legend className="label">
                {t.pickDay} <span className="text-accent">*</span>
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {([1, 2] as const).map((d) => (
                  <label
                    key={d}
                    className={`cursor-pointer rounded-[10px] border-2 px-4 py-2 text-base font-bold transition ${
                      walkDay === d ? "border-accent bg-accent text-white" : "border-line hover:border-muted"
                    }`}
                  >
                    <input
                      type="radio"
                      name="walkDay"
                      value={d}
                      checked={walkDay === d}
                      onChange={() => {
                        setWalkDay(d);
                        setTopicId("");
                      }}
                      className="sr-only"
                    />
                    {dayLabel(d, eventDays)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="label">
              {t.topic} <span className="text-accent">*</span>
            </legend>
            {shownTopics.length === 0 && <p className="mt-2 text-sm text-muted">{t.noTopicsToday}</p>}
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {shownTopics.map((topic) => (
                <label
                  key={topic.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-[10px] border-2 p-4 transition ${
                    topicId === topic.id ? "border-accent bg-accent-soft" : "border-line hover:border-muted"
                  }`}
                >
                  <input
                    type="radio"
                    name="topic"
                    value={topic.id}
                    checked={topicId === topic.id}
                    onChange={() => {
                      setTopicId(topic.id);
                      setSlotKey("");
                      setMentorId("");
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="headline text-3xl">{lang === "id" ? topic.name_id : topic.name_en}</span>
                </label>
              ))}
            </div>
          </fieldset>

        </section>

        <section className="card space-y-4">
          <h2 className="section-title">{t.sectionVisit}</h2>
          <p className="text-sm text-muted">
            <span className="font-bold text-ink">{visit === "scheduled" ? t.visitScheduled : t.visitWalkIn}</span>
            {" · "}
            {visit === "scheduled" ? t.visitScheduledHint : t.visitWalkInHint}
          </p>
          {chooseMentor && mentors.length > 0 && (
            <fieldset>
              <legend className="label">{t.pickMentor}</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {[{ id: "", name: t.anyMentor }, ...mentors].map((m) => (
                  <Choice
                    key={m.id || "any"}
                    name="mentor"
                    value={m.id}
                    checked={mentorId === m.id}
                    onChange={() => {
                      setMentorId(m.id);
                      setSlotKey("");
                    }}
                    label={m.name}
                  />
                ))}
              </div>
            </fieldset>
          )}
          {visit === "scheduled" && (
            <fieldset>
              <legend className="label">
                {t.pickTime} <span className="text-accent">*</span>
              </legend>
              {!topicId ? (
                <p className="mt-2 text-sm text-muted">{t.pickTopicFirst}</p>
              ) : topicSlots.length === 0 ? (
                <p className="mt-2 text-sm text-muted">
                  {t.noSlots}{" "}
                  <button type="button" onClick={() => switchMode("walk_in")} className="font-medium text-accent underline">
                    {t.switchToWalkIn}
                  </button>
                </p>
              ) : (
                ([1, 2] as const).map((day) => {
                  const list = topicSlots.filter((x) => x.day === day);
                  if (!list.length) return null;
                  return (
                    <div key={day} className="mt-3">
                      <p className="section-title text-sm text-muted">{dayLabel(day, eventDays)}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {list.map((x) => {
                          const key = `${x.day}|${x.start}`;
                          return (
                            <label
                              key={key}
                              className={`cursor-pointer rounded-[10px] border-2 px-4 py-2 text-base font-bold tabular-nums transition ${
                                slotKey === key ? "border-accent bg-accent text-white" : "border-line hover:border-muted"
                              }`}
                            >
                              <input
                                type="radio"
                                name="slot"
                                value={key}
                                checked={slotKey === key}
                                onChange={() => setSlotKey(key)}
                                className="sr-only"
                              />
                              {x.start}–{x.end}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </fieldset>
          )}
        </section>

        <section className="card space-y-4">
          <h2 className="section-title">{t.sectionFiles}</h2>
          <Field label={t.cv} required>
            <input className="file-input" type="file" accept="application/pdf,.pdf" onChange={pickFile("cv")} />
          </Field>
          <p className="text-sm text-muted">{t.portfolioHint}</p>
          <Field label={t.portfolioFile}>
            <input className="file-input" type="file" accept="application/pdf,.pdf" onChange={pickFile("portfolio")} />
          </Field>
          <Field label={t.portfolioUrl}>
            <input className="input" type="url" value={fields.portfolioUrl} onChange={set("portfolioUrl")} placeholder={t.portfolioUrlPh} />
          </Field>
        </section>

        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--accent)]" />
          <span>
            {t.consent} <span className="text-accent">*</span>
          </span>
        </label>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {t.errors[error]}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn-primary w-full py-3.5 text-base sm:w-auto sm:px-10">
          {status === "uploading" ? t.uploading : status === "submitting" ? t.submitting : visit === "scheduled" ? t.submitScheduled : t.submit}
        </button>
      </form>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="batik-ground">
      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
        <h1 className="headline mb-4 text-6xl sm:text-8xl">{title}</h1>
        {children}
      </main>
    </div>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="label">
        {label} {required && <span className="text-accent">*</span>}
      </span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

function Choice({
  name,
  value,
  checked,
  onChange,
  label,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  label: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-[10px] border px-3 py-2.5 text-sm transition ${
        checked ? "border-accent bg-accent-soft" : "border-line hover:border-muted"
      }`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="accent-[var(--accent)]" />
      {label}
    </label>
  );
}
