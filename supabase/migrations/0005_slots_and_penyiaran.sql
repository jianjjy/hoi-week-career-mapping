-- Scheduled + walk-in slots, and a third topic (Penyiaran).
-- Additive only: nothing is dropped, call_next keeps its signature.
--
-- Each instructor has a list of 15-minute slots on event day 1 or 2. A slot is either
-- 'scheduled' (an applicant books that exact time in advance) or 'walk_in' (people in the
-- walk-in queue are called). Time with no slot row is a break (Stage focus, lunch, "x").

alter table public.settings
  add column if not exists day1_date date,
  add column if not exists day2_date date;

insert into public.topics (name_en, name_id, sort)
select 'Broadcasting', 'Penyiaran', coalesce((select max(sort) from public.topics), 0) + 1
where not exists (select 1 from public.topics where name_id = 'Penyiaran');

create table if not exists public.instructor_slots (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  day smallint not null default 1 check (day in (1, 2)),
  start_time time not null,
  end_time time not null,
  kind text not null check (kind in ('scheduled', 'walk_in')),
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (instructor_id, day, start_time)
);
create index if not exists instructor_slots_instructor_idx on public.instructor_slots (instructor_id, day, start_time);
alter table public.instructor_slots enable row level security;

alter table public.applicants
  add column if not exists visit_kind text not null default 'walk_in' check (visit_kind in ('walk_in', 'scheduled')),
  add column if not exists slot_id uuid references public.instructor_slots (id) on delete set null;
-- One booking per slot.
create unique index if not exists applicants_slot_uniq on public.applicants (slot_id) where slot_id is not null;

-- ---------------------------------------------------------------------------
-- Walk-in queue: scheduled people are never picked by "Call next".
-- (Same signature as before, so existing grants stay.)
-- ---------------------------------------------------------------------------
create or replace function public.call_next(p_instructor uuid, p_finish text default 'done')
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_topic uuid;
  v_next applicants%rowtype;
  v_almost uuid[];
begin
  if p_finish not in ('done', 'no_show') then
    raise exception 'INVALID_STATUS';
  end if;
  select topic_id into v_topic from instructors where id = p_instructor and active;
  if v_topic is null then
    raise exception 'INVALID_INSTRUCTOR';
  end if;

  perform pg_advisory_xact_lock(hashtext('queue:' || v_topic::text));

  update applicants
     set queue_status = p_finish, finished_at = now()
   where instructor_id = p_instructor and queue_status = 'called';

  select * into v_next
    from applicants
   where topic_id = v_topic and queue_status = 'waiting' and visit_kind = 'walk_in'
   order by queue_number
   limit 1;

  if not found then
    return jsonb_build_object('called', null, 'almost', '[]'::jsonb);
  end if;

  update applicants
     set queue_status = 'called', instructor_id = p_instructor, called_at = now(), almost_notified = true
   where id = v_next.id;

  select coalesce(array_agg(id), '{}') into v_almost from (
    select id, almost_notified from applicants
     where topic_id = v_topic and queue_status = 'waiting' and visit_kind = 'walk_in'
     order by queue_number
     limit 2
  ) s
  where not s.almost_notified;

  update applicants set almost_notified = true where id = any (v_almost);

  return jsonb_build_object('called', v_next.id, 'almost', to_jsonb(v_almost));
end;
$$;

-- ---------------------------------------------------------------------------
-- Instructor calls someone who booked one of THEIR scheduled slots. Their current
-- person (if any) is marked p_finish first.
-- ---------------------------------------------------------------------------
create or replace function public.call_booked(p_instructor uuid, p_applicant uuid, p_finish text default 'done')
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_topic uuid;
  v_target applicants%rowtype;
begin
  if p_finish not in ('done', 'no_show') then
    raise exception 'INVALID_STATUS';
  end if;
  select topic_id into v_topic from instructors where id = p_instructor and active;
  if v_topic is null then
    raise exception 'INVALID_INSTRUCTOR';
  end if;

  perform pg_advisory_xact_lock(hashtext('queue:' || v_topic::text));

  select a.* into v_target
    from applicants a
    join instructor_slots s on s.id = a.slot_id
   where a.id = p_applicant and s.instructor_id = p_instructor and a.queue_status = 'waiting'
   for update of a;
  if not found then
    raise exception 'NOT_YOUR_BOOKING';
  end if;

  update applicants
     set queue_status = p_finish, finished_at = now()
   where instructor_id = p_instructor and queue_status = 'called';

  update applicants
     set queue_status = 'called', instructor_id = p_instructor, called_at = now()
   where id = v_target.id;

  return jsonb_build_object('called', v_target.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Join the queue AND book a scheduled slot in one step. p_day/p_start name a time
-- that at least one active instructor of the topic still has free as 'scheduled'.
-- If none is free the whole call is rolled back (no number is used up).
-- ---------------------------------------------------------------------------
create or replace function public.join_queue_scheduled(
  p_email text,
  p_full_name text,
  p_phone text,
  p_education text,
  p_looking_for text,
  p_institution text,
  p_major text,
  p_study_year text,
  p_career_goals text,
  p_skills text,
  p_linkedin_url text,
  p_motivation text,
  p_topic_id uuid,
  p_cv_path text,
  p_portfolio_path text,
  p_portfolio_url text,
  p_language text,
  p_day smallint,
  p_start time
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_res jsonb;
  v_slot uuid;
begin
  perform pg_advisory_xact_lock(hashtext('slots:' || p_topic_id::text));

  v_res := join_queue(
    p_email, p_full_name, p_phone, p_education, p_looking_for, p_institution, p_major, p_study_year,
    p_career_goals, p_skills, p_linkedin_url, p_motivation, p_topic_id, p_cv_path, p_portfolio_path,
    p_portfolio_url, p_language
  );

  -- This email already had a live ticket: it is returned unchanged, nothing is booked.
  if (v_res ->> 'existing')::boolean then
    return v_res;
  end if;

  select s.id into v_slot
    from instructor_slots s
    join instructors i on i.id = s.instructor_id
   where i.topic_id = p_topic_id and i.active
     and s.kind = 'scheduled' and s.day = p_day and s.start_time = p_start
     and not exists (select 1 from applicants a where a.slot_id = s.id)
   order by i.name, i.id
   limit 1;
  if v_slot is null then
    raise exception 'SLOT_TAKEN';
  end if;

  update applicants
     set slot_id = v_slot, visit_kind = 'scheduled'
   where ticket_token = (v_res ->> 'token')::uuid;

  return v_res;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.call_booked(uuid, uuid, text)',
    'public.join_queue_scheduled(text, text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, smallint, time)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon, authenticated', f);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on table public.instructor_slots to service_role';
  end if;
end $$;
