-- Walk-in and scheduled (Terjadwal) people get their own number sequence per topic,
-- so a walk-in "WA-003" and a booked "TA-003" are never confused with each other.
-- Walk-in numbers keep using topics.queue_counter; scheduled ones use the new
-- topics.scheduled_counter. Safe to run more than once.

alter table public.topics
  add column if not exists scheduled_counter int not null default 0;

-- The same number may now exist once per type within a topic.
drop index if exists public.applicants_topic_queue_uniq;
create unique index if not exists applicants_topic_kind_queue_uniq
  on public.applicants (topic_id, visit_kind, queue_number) where queue_number is not null;

-- Renumber everyone once, 1, 2, 3 ... per topic and type, in the order they joined, so
-- neither sequence has gaps left over from the shared counter. Queue order does not change.
-- Skipped if it already ran (any scheduled_counter above 0).
do $$
begin
  if not exists (select 1 from public.topics where scheduled_counter > 0) then
    update public.applicants set queue_number = -queue_number where queue_number > 0;
    update public.applicants a
       set queue_number = r.n
      from (
        select id, row_number() over (partition by topic_id, visit_kind order by -queue_number) as n
          from public.applicants
         where queue_number is not null
      ) r
     where a.id = r.id;
    update public.topics t
       set queue_counter = coalesce((
             select max(queue_number) from public.applicants a
              where a.topic_id = t.id and a.visit_kind = 'walk_in'), 0),
           scheduled_counter = coalesce((
             select max(queue_number) from public.applicants a
              where a.topic_id = t.id and a.visit_kind = 'scheduled'), 0);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Same as before, but the booking takes the next scheduled number and gives the
-- walk-in number back. join_queue's update of the topic row keeps that row locked
-- until this transaction ends, so nobody else can have taken a walk-in number in between.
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
  v_number int;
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

  update topics
     set queue_counter = queue_counter - 1,
         scheduled_counter = scheduled_counter + 1
   where id = p_topic_id
  returning scheduled_counter into v_number;

  update applicants
     set slot_id = v_slot, visit_kind = 'scheduled', queue_number = v_number
   where ticket_token = (v_res ->> 'token')::uuid;

  return v_res;
end;
$$;
-- create or replace keeps the existing grants (service role only).
