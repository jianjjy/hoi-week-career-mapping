"use server";

import { randomUUID } from "crypto";
import { adminDb, BUCKET } from "@/lib/supabase/admin";
import type { ErrorCode } from "@/lib/i18n";
import { CV_MAX, PORTFOLIO_MAX } from "@/lib/limits";
import { educationGroup, GRADUATED, isConcern, isEducation, SCHOOL_CLASSES, workStatus } from "@/lib/options";
import { loadOpenSlots, type OpenSlot } from "@/lib/open-slots";
import { isDay, type EventDays } from "@/lib/slots";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type UploadTargets = {
  folder: string;
  cv: { path: string; token: string };
  portfolio: { path: string; token: string } | null;
};

/** Signed upload URLs so the browser uploads straight to private storage (no server size limits). */
export async function createUploadTargets(withPortfolio: boolean): Promise<UploadTargets | { error: ErrorCode }> {
  const open = await registrationOpen();
  if (!open) return { error: "QUEUE_CLOSED" };
  const folder = randomUUID();
  const storage = adminDb().storage.from(BUCKET);
  const cv = await storage.createSignedUploadUrl(`${folder}/cv.pdf`);
  if (cv.error) return { error: "UPLOAD" };
  let portfolio: UploadTargets["portfolio"] = null;
  if (withPortfolio) {
    const p = await storage.createSignedUploadUrl(`${folder}/portfolio.pdf`);
    if (p.error) return { error: "UPLOAD" };
    portfolio = { path: p.data.path, token: p.data.token };
  }
  return { folder, cv: { path: cv.data.path, token: cv.data.token }, portfolio };
}

async function registrationOpen() {
  const { data } = await adminDb().from("settings").select("registration_deadline, queue_open").eq("id", 1).single();
  if (data && data.queue_open === false) return false;
  return !data?.registration_deadline || new Date(data.registration_deadline) > new Date();
}

/** Fresh list of bookable times (used when someone else just took the one on screen). */
export async function fetchOpenSlots(): Promise<{ slots: OpenSlot[]; days: EventDays }> {
  return loadOpenSlots();
}

export type RegistrationInput = {
  fullName: string;
  email: string;
  phone: string;
  education: string;
  lookingFor: string;
  /** Free text when lookingFor is "other". */
  concernOther: string;
  institution: string;
  major: string;
  /** Class (SMP/SMA), semester (studying) or graduation year. */
  studyYear: string;
  workStatus: string;
  currentJob: string;
  linkedinUrl: string;
  careerGoals: string;
  skills: string;
  topicId: string;
  folder: string;
  hasPortfolioFile: boolean;
  portfolioUrl: string;
  consent: boolean;
  language: "en" | "id";
  /** "walk_in" = take a queue number; "scheduled" = book the time slotDay + slotStart. */
  visit: "walk_in" | "scheduled";
  slotDay: number;
  slotStart: string;
  /** Mentor picked on /jadwal when the topic allows it; "" = whoever is free. */
  instructorId: string;
};

export type RegistrationResult =
  | { ok: true; token: string; existing: boolean }
  | { ok: false; error: ErrorCode };

function clean(value: unknown, max = 2000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isHttpUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export async function submitRegistration(raw: RegistrationInput): Promise<RegistrationResult> {
  const input = {
    fullName: clean(raw.fullName, 200),
    email: clean(raw.email, 254).toLowerCase(),
    phone: clean(raw.phone, 50),
    education: clean(raw.education, 10),
    lookingFor: clean(raw.lookingFor, 20),
    concernOther: clean(raw.concernOther, 300),
    institution: clean(raw.institution, 200),
    major: clean(raw.major, 200),
    studyYear: clean(raw.studyYear, 50),
    workStatus: clean(raw.workStatus, 20),
    currentJob: clean(raw.currentJob, 200),
    linkedinUrl: clean(raw.linkedinUrl, 500),
    careerGoals: clean(raw.careerGoals),
    skills: clean(raw.skills),
    topicId: clean(raw.topicId, 36),
    folder: clean(raw.folder, 36),
    portfolioUrl: clean(raw.portfolioUrl, 500),
  };

  const required = [
    input.fullName, input.email, input.phone, input.education, input.lookingFor, input.institution,
    input.studyYear, input.careerGoals, input.skills,
  ];
  if (required.some((v) => !v)) return { ok: false, error: "REQUIRED" };
  if (!isEducation(input.education) || !isConcern(input.lookingFor)) return { ok: false, error: "REQUIRED" };
  if (input.lookingFor === "other" && !input.concernOther) return { ok: false, error: "REQUIRED" };
  if (input.lookingFor !== "other") input.concernOther = "";

  // The study and work questions depend on the education level.
  const group = educationGroup(input.education);
  const work = workStatus(input.workStatus);
  if (group === "school") {
    if (![...(SCHOOL_CLASSES[input.education] ?? []), GRADUATED].includes(input.studyYear)) {
      return { ok: false, error: "REQUIRED" };
    }
    if (input.education !== "SMA") input.major = "";
    const graduated = input.studyYear === GRADUATED;
    if (graduated && (!work || work.studying)) return { ok: false, error: "REQUIRED" };
    if (!graduated) input.workStatus = "";
  } else {
    if (!input.major || !work) return { ok: false, error: "REQUIRED" };
  }
  if (!work?.working || !input.workStatus) input.currentJob = "";
  if (!EMAIL_RE.test(input.email)) return { ok: false, error: "EMAIL" };
  if (input.linkedinUrl && !isHttpUrl(input.linkedinUrl)) return { ok: false, error: "URL" };
  if (input.portfolioUrl && !isHttpUrl(input.portfolioUrl)) return { ok: false, error: "URL" };
  if (!raw.consent) return { ok: false, error: "CONSENT" };
  if (!UUID_RE.test(input.topicId)) return { ok: false, error: "INVALID_TOPIC" };
  if (!UUID_RE.test(input.folder)) return { ok: false, error: "CV_MISSING" };
  if (!raw.hasPortfolioFile && !input.portfolioUrl) return { ok: false, error: "PORTFOLIO_MISSING" };

  const scheduled = raw.visit === "scheduled";
  if (scheduled && (!isDay(raw.slotDay) || !/^\d{2}:\d{2}$/.test(String(raw.slotStart)))) {
    return { ok: false, error: "SLOT_MISSING" };
  }

  const db = adminDb();

  // Check the uploaded files really exist and respect the size limits.
  const { data: files, error: listError } = await db.storage.from(BUCKET).list(input.folder);
  if (listError) return { ok: false, error: "UPLOAD" };
  const size = (name: string) => {
    const f = files?.find((x) => x.name === name);
    return f ? Number(f.metadata?.size ?? 0) : null;
  };
  const cvSize = size("cv.pdf");
  if (cvSize === null) return { ok: false, error: "CV_MISSING" };
  if (cvSize > CV_MAX) return { ok: false, error: "CV_TOO_BIG" };
  const portfolioSize = raw.hasPortfolioFile ? size("portfolio.pdf") : null;
  if (raw.hasPortfolioFile && portfolioSize === null) return { ok: false, error: "UPLOAD" };
  if (portfolioSize !== null && portfolioSize > PORTFOLIO_MAX) return { ok: false, error: "PORTFOLIO_TOO_BIG" };

  const cvPath = `${input.folder}/cv.pdf`;
  const portfolioPath = raw.hasPortfolioFile ? `${input.folder}/portfolio.pdf` : null;

  const args = {
    p_email: input.email,
    p_full_name: input.fullName,
    p_phone: input.phone,
    p_education: input.education,
    p_looking_for: input.lookingFor,
    p_institution: input.institution,
    p_major: input.major,
    p_study_year: input.studyYear,
    p_career_goals: input.careerGoals,
    p_skills: input.skills,
    p_linkedin_url: input.linkedinUrl,
    p_motivation: "",
    p_topic_id: input.topicId,
    p_cv_path: cvPath,
    p_portfolio_path: portfolioPath,
    p_portfolio_url: input.portfolioUrl,
    p_language: raw.language === "id" ? "id" : "en",
  };
  // A picked mentor only counts on a scheduled booking, for a topic that allows choosing.
  let mentor: string | null = null;
  const wanted = clean(raw.instructorId, 36);
  if (scheduled && UUID_RE.test(wanted)) {
    const [topic, instructor] = await Promise.all([
      db.from("topics").select("*").eq("id", input.topicId).maybeSingle(),
      db.from("instructors").select("id").eq("id", wanted).eq("topic_id", input.topicId).eq("active", true).maybeSingle(),
    ]);
    if (topic.data?.choose_mentor === true && instructor.data) mentor = wanted;
  }

  const { data, error } = !scheduled
    ? await db.rpc("join_queue", args)
    : mentor
      ? await db.rpc("join_queue_scheduled_mentor", { ...args, p_day: raw.slotDay, p_start: raw.slotStart, p_instructor: mentor })
      : await db.rpc("join_queue_scheduled", { ...args, p_day: raw.slotDay, p_start: raw.slotStart });

  if (error) {
    const known: ErrorCode[] = ["QUEUE_CLOSED", "INVALID_TOPIC", "SLOT_TAKEN"];
    const code = known.find((k) => error.message.includes(k));
    if (!code) console.error("join_queue", error);
    return { ok: false, error: code ?? "UNKNOWN" };
  }

  const result = data as {
    token: string;
    existing: boolean;
    old_cv_path?: string | null;
    old_portfolio_path?: string | null;
  };

  if (!result.existing) {
    // Saved apart from join_queue so the queue functions stay as they are. Needs the columns from
    // migration 0009; until it runs this update fails, is logged, and the ticket still works.
    const extra = await db
      .from("applicants")
      .update({
        work_status: input.workStatus || null,
        current_job: input.currentJob || null,
        concern_other: input.concernOther || null,
      })
      .eq("ticket_token", result.token);
    if (extra.error) console.error("applicant extra fields", extra.error);
  }

  if (result.existing) {
    // This email already has a live ticket: keep it and drop the files just uploaded.
    const fresh = [cvPath, portfolioPath].filter((p): p is string => !!p);
    await db.storage.from(BUCKET).remove(fresh);
    return { ok: true, token: result.token, existing: true };
  }

  // A finished ticket was replaced by this new one: remove its old files.
  const stale = [result.old_cv_path, result.old_portfolio_path].filter(
    (p): p is string => !!p && !p.startsWith(`${input.folder}/`),
  );
  if (stale.length) await db.storage.from(BUCKET).remove(stale);

  return { ok: true, token: result.token, existing: false };
}
