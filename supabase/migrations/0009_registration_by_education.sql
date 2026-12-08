-- Registration form by education level (SMP/SMA vs kuliah) and the "concern" question.
-- Adds three optional columns. The concern choice itself is still stored in looking_for,
-- and the removed "mengapa" question keeps its old answers in motivation (new entries save '').
-- Safe to run more than once in the Supabase SQL Editor.
alter table public.applicants
  add column if not exists work_status text,
  add column if not exists current_job text,
  add column if not exists concern_other text;

-- Let PostgREST see the new columns straight away.
notify pgrst, 'reload schema';
