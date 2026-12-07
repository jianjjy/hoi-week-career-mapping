// Choices for the registration form. Codes are stored; labels are shown.

/** "school" levels ask for school + class; "uni" levels ask for campus, major, semester and work status. */
export const EDUCATION = [
  { code: "SMP", group: "school", en: "SMP (junior high)", id: "SMP" },
  { code: "SMA", group: "school", en: "SMA/SMK (senior high)", id: "SMA/SMK" },
  { code: "D3", group: "uni", en: "D3/D4 (diploma)", id: "D3/D4 (diploma)" },
  { code: "S1", group: "uni", en: "S1 (bachelor's)", id: "S1" },
  { code: "S2", group: "uni", en: "S2 (master's)", id: "S2" },
  { code: "S3", group: "uni", en: "S3 (doctorate)", id: "S3" },
] as const;

export type EduGroup = "school" | "uni";
export const educationGroup = (code: string | null): EduGroup | null =>
  EDUCATION.find((e) => e.code === code)?.group ?? null;

/** Classes per school level. "lulus" = already graduated from that school. */
export const SCHOOL_CLASSES: Record<string, string[]> = {
  SMP: ["Kelas 7", "Kelas 8", "Kelas 9"],
  SMA: ["Kelas 10", "Kelas 11", "Kelas 12"],
};
export const GRADUATED = "Sudah lulus";

/** Current activity. "studying" options are only offered to university levels. */
export const WORK_STATUS = [
  { code: "studying", studying: true, working: false, en: "Studying", id: "Masih kuliah" },
  { code: "study_work", studying: true, working: true, en: "Studying and working", id: "Kuliah sambil bekerja" },
  { code: "working", studying: false, working: true, en: "Graduated, employed", id: "Sudah lulus, bekerja" },
  { code: "freelance", studying: false, working: true, en: "Graduated, freelance / own business", id: "Sudah lulus, freelance / usaha sendiri" },
  { code: "not_working", studying: false, working: false, en: "Graduated, not working yet", id: "Sudah lulus, belum bekerja" },
] as const;

export const workStatus = (code: string | null) => WORK_STATUS.find((w) => w.code === code);
export const workStatusLabel = (code: string | null) => workStatus(code)?.id ?? code ?? "";
export const isWorkStatus = (v: string) => WORK_STATUS.some((w) => w.code === v);

/** "Apa yang ingin kamu bahas?" Stored in applicants.looking_for. */
export const CONCERNS = [
  {
    group: "Arah & pendidikan",
    items: [
      { code: "choose_major", en: "Choosing a school / major", id: "Memilih jurusan atau tempat kuliah" },
      { code: "career_path", en: "Finding my career path", id: "Menentukan jalur karier" },
    ],
  },
  {
    group: "Karya & keahlian",
    items: [
      { code: "portfolio", en: "Building a portfolio", id: "Membangun atau menilai portofolio" },
      { code: "skills", en: "Growing my skills", id: "Mengembangkan keahlian" },
    ],
  },
  {
    group: "Masuk industri",
    items: [
      { code: "first_job", en: "Internship or first job", id: "Magang atau pekerjaan pertama" },
      { code: "job_search", en: "Finding a job", id: "Mencari pekerjaan" },
      { code: "career_change", en: "Switching careers", id: "Pindah karier" },
      { code: "freelance", en: "Freelancing / working independently", id: "Freelance atau berkarya mandiri" },
    ],
  },
  {
    group: "Lainnya",
    items: [{ code: "other", en: "Other", id: "Lainnya" }],
  },
] as const;

const CONCERN_ITEMS = CONCERNS.flatMap((g) => g.items as readonly { code: string; en: string; id: string }[]);

// Answers given before the concern question replaced "Apa yang sedang kamu cari?".
const LEGACY_LOOKING_FOR: Record<string, string> = {
  new_job: "Mencari pekerjaan baru",
  casual: "Sekadar melihat-lihat lowongan",
};

export const educationLabel = (code: string | null) => EDUCATION.find((e) => e.code === code)?.id ?? code ?? "—";
export const lookingForLabel = (code: string | null) =>
  CONCERN_ITEMS.find((e) => e.code === code)?.id ?? (code && LEGACY_LOOKING_FOR[code]) ?? code ?? "—";
export const isEducation = (v: string) => EDUCATION.some((e) => e.code === v);
export const isConcern = (v: string) => CONCERN_ITEMS.some((e) => e.code === v);

type StudyFields = {
  education: string | null;
  institution: string | null;
  major: string | null;
  study_year: string | null;
  work_status?: string | null;
  current_job?: string | null;
};

/** One line on school/campus for staff views, e.g. "SMA/SMK · Kelas 11 · SMAN 1 (IPA)". */
export function studySummary(a: StudyFields) {
  const parts = [educationLabel(a.education), a.study_year, a.institution, a.major].filter(
    (x) => x && x !== "—",
  );
  return parts.join(" · ");
}

/** Work status + job for staff views, or "" when there is none. */
export function workSummary(a: StudyFields) {
  const status = a.work_status ? workStatusLabel(a.work_status) : "";
  return [status, a.current_job].filter(Boolean).join(": ");
}
