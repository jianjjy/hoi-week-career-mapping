// Choices for the registration form. Codes are stored; labels are shown.
export const EDUCATION = [
  { code: "SMP", en: "SMP (junior high)", id: "SMP" },
  { code: "SMA", en: "SMA/SMK (senior high)", id: "SMA/SMK" },
  { code: "S1", en: "S1 (bachelor's)", id: "S1" },
  { code: "S2", en: "S2 (master's)", id: "S2" },
  { code: "S3", en: "S3 (doctorate)", id: "S3" },
] as const;

export const LOOKING_FOR = [
  { code: "new_job", en: "Looking for a new job", id: "Mencari pekerjaan baru" },
  { code: "casual", en: "Casually looking for jobs", id: "Sekadar melihat-lihat lowongan" },
  { code: "career_change", en: "Career change", id: "Ingin pindah karier" },
  { code: "first_job", en: "First job or internship", id: "Pekerjaan pertama atau magang" },
  { code: "other", en: "Other", id: "Lainnya" },
] as const;

export const educationLabel = (code: string | null) => EDUCATION.find((e) => e.code === code)?.en ?? code ?? "—";
export const lookingForLabel = (code: string | null) => LOOKING_FOR.find((e) => e.code === code)?.en ?? code ?? "—";
export const isEducation = (v: string) => EDUCATION.some((e) => e.code === v);
export const isLookingFor = (v: string) => LOOKING_FOR.some((e) => e.code === v);
