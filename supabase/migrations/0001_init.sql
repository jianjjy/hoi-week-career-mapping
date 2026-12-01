-- HoI Week Career Mapping: schema, booking logic and storage.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
--
-- Security model: every table has RLS enabled and NO policies, so the public
-- anon key cannot read or write anything. All access goes through the Next.js
-- server, which uses the service role key after checking who the user is.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Settings (single row)
-- ---------------------------------------------------------------------------
create table public.settings (
  id int primary key default 1 check (id = 1),
  event_name text not null default 'HoI Week Career Mapping',
  registration_deadline timestamptz,
  slot_minutes int not null default 15 check (slot_minutes between 5 and 120),
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- ---------------------------------------------------------------------------
-- Topics, instructors, admins
-- ---------------------------------------------------------------------------
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_id text not null,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.topics (name_en, name_id, sort) values
  ('Animation', 'Animasi', 1),
  ('Documentary', 'Dokumenter', 2);

create table public.instructors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique check (email = lower(email)),
  topic_id uuid not null references public.topics (id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Schedule: event sessions are split into slots of settings.slot_minutes.
-- ---------------------------------------------------------------------------
create table public.event_sessions (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- A blocked slot applies to one instructor, one topic, or (both null) everyone.
create table public.blocked_slots (
  id uuid primary key default gen_random_uuid(),
  slot_start timestamptz not null,
  topic_id uuid references public.topics (id) on delete cascade,
  instructor_id uuid references public.instructors (id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Applicants (one row per email; a resubmission replaces the row)
-- ---------------------------------------------------------------------------
create table public.applicants (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  full_name text not null,
  phone text not null,
  institution text not null,
  major text not null,
  study_year text not null,
  career_goals text not null,
  skills text not null,
  linkedin_url text,
  motivation text not null,
  topic_id uuid not null references public.topics (id) on delete restrict,
  instructor_id uuid references public.instructors (id) on delete set null,
  slot_start timestamptz,
  cv_path text not null,
  portfolio_path text,
  portfolio_url text,
  language text not null default 'en',
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (portfolio_path is not null or portfolio_url is not null)
);
create unique index applicants_instructor_slot_uniq
  on public.applicants (instructor_id, slot_start)
  where instructor_id is not null and slot_start is not null;
create index applicants_topic_idx on public.applicants (topic_id);

alter table public.settings enable row level security;
alter table public.topics enable row level security;
alter table public.instructors enable row level security;
alter table public.admins enable row level security;
alter table public.event_sessions enable row level security;
alter table public.blocked_slots enable row level security;
alter table public.applicants enable row level security;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Is this instructor free at this slot (no booking, not blocked)?
create or replace function public.instructor_free(p_instructor uuid, p_topic uuid, p_slot timestamptz)
returns boolean
language sql stable
set search_path = public
as $$
  select not exists (
      select 1 from applicants a
      where a.instructor_id = p_instructor and a.slot_start = p_slot
    )
    and not exists (
      select 1 from blocked_slots b
      where b.slot_start = p_slot
        and (
          b.instructor_id = p_instructor
          or (b.instructor_id is null and (b.topic_id is null or b.topic_id = p_topic))
        )
    );
$$;

-- Every slot of the event (past and future).
create or replace function public.all_slots()
returns table (slot_start timestamptz)
language sql stable
set search_path = public
as $$
  select distinct gs as slot_start
  from event_sessions es
  cross join settings st
  cross join lateral generate_series(
    es.starts_at,
    es.ends_at - make_interval(mins => st.slot_minutes),
    make_interval(mins => st.slot_minutes)
  ) gs
  order by 1;
$$;

-- Future slots of a topic with the number of free instructors.
create or replace function public.slot_availability(p_topic uuid)
returns table (slot_start timestamptz, seats_left int)
language sql stable
set search_path = public
as $$
  select s.slot_start,
         (select count(*)::int
            from instructors i
           where i.topic_id = p_topic
             and i.active
             and instructor_free(i.id, p_topic, s.slot_start)) as seats_left
  from all_slots() s
  where s.slot_start > now()
    and exists (select 1 from topics t where t.id = p_topic and t.active)
  order by 1;
$$;

-- Atomic registration: replaces any earlier submission with the same email,
-- checks the deadline and the slot, and assigns the least-booked free
-- instructor of the topic. Returns the new id and the old file paths so the
-- server can delete the replaced files.
create or replace function public.submit_registration(
  p_email text,
  p_full_name text,
  p_phone text,
  p_institution text,
  p_major text,
  p_study_year text,
  p_career_goals text,
  p_skills text,
  p_linkedin_url text,
  p_motivation text,
  p_topic_id uuid,
  p_slot_start timestamptz,
  p_cv_path text,
  p_portfolio_path text,
  p_portfolio_url text,
  p_language text
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  v_deadline timestamptz;
  v_old applicants%rowtype;
  v_instructor uuid;
  v_id uuid;
begin
  select registration_deadline into v_deadline from settings where id = 1;
  if v_deadline is not null and now() > v_deadline then
    raise exception 'REGISTRATION_CLOSED';
  end if;

  if not exists (select 1 from topics where id = p_topic_id and active) then
    raise exception 'INVALID_TOPIC';
  end if;

  -- Serialise bookings for the same email and for the same topic + slot.
  perform pg_advisory_xact_lock(hashtext('email:' || v_email));
  perform pg_advisory_xact_lock(hashtext('slot:' || p_topic_id::text || ':' || extract(epoch from p_slot_start)::text));

  select * into v_old from applicants where email = v_email;
  if found then
    delete from applicants where id = v_old.id;
  end if;

  if not exists (
    select 1 from slot_availability(p_topic_id) sa
    where sa.slot_start = p_slot_start and sa.seats_left > 0
  ) then
    raise exception 'SLOT_FULL';
  end if;

  select i.id into v_instructor
  from instructors i
  where i.topic_id = p_topic_id
    and i.active
    and instructor_free(i.id, p_topic_id, p_slot_start)
  order by (select count(*) from applicants a where a.instructor_id = i.id), random()
  limit 1;

  if v_instructor is null then
    raise exception 'SLOT_FULL';
  end if;

  insert into applicants (
    email, full_name, phone, institution, major, study_year, career_goals,
    skills, linkedin_url, motivation, topic_id, instructor_id, slot_start,
    cv_path, portfolio_path, portfolio_url, language
  ) values (
    v_email, p_full_name, p_phone, p_institution, p_major, p_study_year, p_career_goals,
    p_skills, nullif(p_linkedin_url, ''), p_motivation, p_topic_id, v_instructor, p_slot_start,
    p_cv_path, nullif(p_portfolio_path, ''), nullif(p_portfolio_url, ''), coalesce(p_language, 'en')
  )
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'slot_start', p_slot_start,
    'replaced', v_old.id is not null,
    'old_cv_path', v_old.cv_path,
    'old_portfolio_path', v_old.portfolio_path
  );
end;
$$;

-- Admin: move a booking to another instructor and/or slot.
create or replace function public.admin_move_booking(
  p_applicant uuid,
  p_instructor uuid,
  p_slot_start timestamptz
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_topic uuid;
begin
  select topic_id into v_topic from instructors where id = p_instructor;
  if v_topic is null then
    raise exception 'INVALID_INSTRUCTOR';
  end if;
  if not exists (select 1 from all_slots() s where s.slot_start = p_slot_start) then
    raise exception 'INVALID_SLOT';
  end if;
  perform pg_advisory_xact_lock(hashtext('slot:' || v_topic::text || ':' || extract(epoch from p_slot_start)::text));
  if exists (
    select 1 from applicants
    where instructor_id = p_instructor and slot_start = p_slot_start and id <> p_applicant
  ) then
    raise exception 'SLOT_TAKEN';
  end if;
  update applicants
     set instructor_id = p_instructor,
         topic_id = v_topic,
         slot_start = p_slot_start
   where id = p_applicant;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
end;
$$;

-- Only the server (service role) may call these functions.
revoke all on function public.instructor_free(uuid, uuid, timestamptz) from public;
revoke all on function public.all_slots() from public;
revoke all on function public.slot_availability(uuid) from public;
revoke all on function public.submit_registration(text, text, text, text, text, text, text, text, text, text, uuid, timestamptz, text, text, text, text) from public;
revoke all on function public.admin_move_booking(uuid, uuid, timestamptz) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.instructor_free(uuid, uuid, timestamptz) from anon, authenticated';
    execute 'revoke all on function public.all_slots() from anon, authenticated';
    execute 'revoke all on function public.slot_availability(uuid) from anon, authenticated';
    execute 'revoke all on function public.submit_registration(text, text, text, text, text, text, text, text, text, text, uuid, timestamptz, text, text, text, text) from anon, authenticated';
    execute 'revoke all on function public.admin_move_booking(uuid, uuid, timestamptz) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.instructor_free(uuid, uuid, timestamptz) to service_role';
    execute 'grant execute on function public.all_slots() to service_role';
    execute 'grant execute on function public.slot_availability(uuid) to service_role';
    execute 'grant execute on function public.submit_registration(text, text, text, text, text, text, text, text, text, text, uuid, timestamptz, text, text, text, text) to service_role';
    execute 'grant execute on function public.admin_move_booking(uuid, uuid, timestamptz) to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for CVs and portfolios (PDF only, 20 MB max).
-- The 5 MB CV limit is enforced by the server.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('applications', 'applications', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
