"use client";

import { useEffect, useMemo, useState } from "react";
import { createUploadTargets, getSlots, submitRegistration, type Slot } from "@/app/actions/register";
import { dict, type ErrorCode, type Lang } from "@/lib/i18n";
import { CV_MAX, PORTFOLIO_MAX } from "@/lib/limits";
import { browserStorage } from "@/lib/supabase/browser";
import { BUCKET_NAME } from "@/lib/bucket";
import { EDUCATION, LOOKING_FOR } from "@/lib/options";
import { fmtDate, fmtDateTime, fmtTime, groupByDate } from "@/lib/time";

export type PublicTopic = { id: string; name_en: string; name_id: string };

type Props = {
  topics: PublicTopic[];
  deadline: string | null;
  closed: boolean;
};

const empty = {
  fullName: "",
  email: "",
  phone: "",
  education: "",
  lookingFor: "",
  institution: "",
  major: "",
  studyYear: "",
  linkedinUrl: "",
  careerGoals: "",
  skills: "",
  motivation: "",
  portfolioUrl: "",
};

const fileKey = (f: File | null) => (f ? `${f.name}:${f.size}:${f.lastModified}` : "");

export default function RegistrationForm({ topics, deadline, closed }: Props) {
  const [lang, setLang] = useState<Lang>("en");
  const t = dict[lang];

  useEffect(() => {
    try {
      const saved = localStorage.getItem("lang");
      if (saved === "en" || saved === "id") setLang(saved);
    } catch {}
  }, []);
  const changeLang = (l: Lang) => {
    setLang(l);
    try {
      localStorage.setItem("lang", l);
    } catch {}
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const [fields, setFields] = useState(empty);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setFields((f) => ({ ...f, [k]: e.target.value }));

  const [topicId, setTopicId] = useState("");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotStart, setSlotStart] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [portfolioFile, setPortfolioFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<"idle" | "uploading" | "submitting">("idle");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [uploaded, setUploaded] = useState<{ folder: string; key: string } | null>(null);
  const [done, setDone] = useState<{ slotStart: string; topicId: string } | null>(null);

  const loadSlots = async (id: string) => {
    setSlots(null);
    setSlots(await getSlots(id));
  };

  useEffect(() => {
    if (!topicId) return;
    setSlotStart("");
    void loadSlots(topicId);
  }, [topicId]);

  const slotGroups = useMemo(() => groupByDate(slots ?? [], (s) => s.slot_start), [slots]);
  const topicName = (id: string) => {
    const topic = topics.find((x) => x.id === id);
    return topic ? (lang === "id" ? topic.name_id : topic.name_en) : "";
  };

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
    if (!topicId) return setError("INVALID_TOPIC");
    if (!slotStart) return setError("SLOT");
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
        slotStart,
        folder,
        hasPortfolioFile: !!portfolioFile,
        consent,
        language: lang,
      });
      setStatus("idle");
      if (result.ok) {
        setDone({ slotStart: result.slotStart, topicId: result.topicId });
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setError(result.error);
        if (result.error === "SLOT_FULL") {
          setSlotStart("");
          void loadSlots(topicId);
        }
      }
    } catch (err) {
      console.error(err);
      setStatus("idle");
      setError("UPLOAD");
    }
  };

  const reset = () => {
    setFields(empty);
    setTopicId("");
    setSlots(null);
    setSlotStart("");
    setCvFile(null);
    setPortfolioFile(null);
    setConsent(false);
    setUploaded(null);
    setDone(null);
    setError(null);
  };

  const langToggle = (
    <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-sm" role="group" aria-label="Language">
      {(["en", "id"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => changeLang(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-3 py-1 font-medium transition ${
            lang === l ? "bg-ink text-surface" : "text-muted hover:text-ink"
          }`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  if (closed) {
    return (
      <Shell toggle={langToggle} title={t.title}>
        <div className="card text-center">
          <h2 className="text-xl font-semibold">{t.closedTitle}</h2>
          <p className="mt-2 text-muted">{t.closedBody}</p>
        </div>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell toggle={langToggle} title={t.title}>
        <div className="card text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-accent-soft text-2xl text-accent">✓</div>
          <h2 className="text-2xl font-semibold">{t.thanksTitle}</h2>
          <p className="mt-2 text-muted">{t.thanksBody}</p>
          <dl className="mx-auto mt-6 grid max-w-sm gap-3 text-left">
            <div className="rounded-lg bg-canvas p-3">
              <dt className="text-xs uppercase tracking-wide text-muted">{t.thanksTopic}</dt>
              <dd className="font-medium">{topicName(done.topicId)}</dd>
            </div>
            <div className="rounded-lg bg-canvas p-3">
              <dt className="text-xs uppercase tracking-wide text-muted">{t.thanksTime}</dt>
              <dd className="font-medium">{fmtDateTime(done.slotStart, lang)} WIB</dd>
            </div>
          </dl>
          <p className="mt-6 text-sm text-muted">{t.thanksNote}</p>
          <button type="button" onClick={reset} className="btn-secondary mt-6">
            {t.registerAnother}
          </button>
        </div>
      </Shell>
    );
  }

  const busy = status !== "idle";

  return (
    <Shell toggle={langToggle} title={t.title}>
      <p className="text-muted">{t.intro}</p>
      {deadline && (
        <p className="mt-2 text-sm text-muted">
          {t.deadline}: <span className="font-medium text-ink">{fmtDateTime(deadline, lang)} WIB</span>
        </p>
      )}

      <form onSubmit={onSubmit} className="mt-8 space-y-6" noValidate>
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
              <select className="input" value={fields.education} onChange={set("education")} required>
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
          <fieldset>
            <legend className="label">
              {t.lookingFor} <span className="text-accent">*</span>
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {LOOKING_FOR.map((o) => (
                <label
                  key={o.code}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition ${
                    fields.lookingFor === o.code ? "border-accent bg-accent-soft" : "border-line hover:border-muted"
                  }`}
                >
                  <input
                    type="radio"
                    name="lookingFor"
                    value={o.code}
                    checked={fields.lookingFor === o.code}
                    onChange={set("lookingFor")}
                    className="accent-[var(--accent)]"
                  />
                  {o[lang]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.institution} required>
              <input className="input" value={fields.institution} onChange={set("institution")} required />
            </Field>
            <Field label={t.major} required>
              <input className="input" value={fields.major} onChange={set("major")} required />
            </Field>
            <Field label={t.studyYear} required>
              <input className="input" value={fields.studyYear} onChange={set("studyYear")} placeholder={t.studyYearPh} required />
            </Field>
          </div>
          <Field label={t.linkedin}>
            <input className="input" type="url" value={fields.linkedinUrl} onChange={set("linkedinUrl")} placeholder="https://linkedin.com/in/…" />
          </Field>
          <Field label={t.careerGoals} required>
            <textarea className="input min-h-24" value={fields.careerGoals} onChange={set("careerGoals")} placeholder={t.careerGoalsPh} required />
          </Field>
          <Field label={t.skills} required>
            <textarea className="input min-h-20" value={fields.skills} onChange={set("skills")} placeholder={t.skillsPh} required />
          </Field>
          <Field label={t.motivation} required>
            <textarea className="input min-h-24" value={fields.motivation} onChange={set("motivation")} required />
          </Field>
        </section>

        <section className="card space-y-4">
          <h2 className="section-title">{t.sectionTopic}</h2>
          <fieldset>
            <legend className="label">
              {t.topic} <span className="text-accent">*</span>
            </legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {topics.map((topic) => (
                <label
                  key={topic.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${
                    topicId === topic.id ? "border-accent bg-accent-soft" : "border-line hover:border-muted"
                  }`}
                >
                  <input
                    type="radio"
                    name="topic"
                    value={topic.id}
                    checked={topicId === topic.id}
                    onChange={() => setTopicId(topic.id)}
                    className="accent-[var(--accent)]"
                  />
                  <span className="font-medium">{lang === "id" ? topic.name_id : topic.name_en}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <p className="label">
              {t.time} <span className="text-accent">*</span>
            </p>
            {!topicId ? (
              <p className="mt-2 text-sm text-muted">{t.pickTopicFirst}</p>
            ) : slots === null ? (
              <p className="mt-2 text-sm text-muted">{t.loadingSlots}</p>
            ) : slots.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t.noSlots}</p>
            ) : (
              <div className="mt-2 space-y-4">
                {slotGroups.map(([day, daySlots]) => (
                  <div key={day}>
                    <p className="mb-2 text-sm font-medium">{fmtDate(daySlots[0].slot_start, lang)}</p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {daySlots.map((s) => (
                        <button
                          type="button"
                          key={s.slot_start}
                          onClick={() => setSlotStart(s.slot_start)}
                          aria-pressed={slotStart === s.slot_start}
                          className={`rounded-lg border px-2 py-2 text-sm font-medium tabular-nums transition ${
                            slotStart === s.slot_start
                              ? "border-accent bg-accent text-white"
                              : "border-line hover:border-accent"
                          }`}
                        >
                          {fmtTime(s.slot_start)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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

        <button type="submit" disabled={busy} className="btn-primary w-full sm:w-auto">
          {status === "uploading" ? t.uploading : status === "submitting" ? t.submitting : t.submit}
        </button>
      </form>
    </Shell>
  );
}

function Shell({ toggle, title, children }: { toggle: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:py-12">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {toggle}
      </div>
      {children}
    </main>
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
