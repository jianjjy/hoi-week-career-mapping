-- Scheduled (Terjadwal) numbers follow the slot time, not the order people booked in.
-- Number = day * 100 + the slot's place in that day's scheduled slots for the topic
-- (by start time, then instructor). E.g. Animasi Hari 1: 13:00 -> TA-101, 13:15 -> TA-102,
-- Hari 2 starts at TA-201. The same slot always gets the same number.
-- Safe to run more than once.

-- Numbers come from the slot, which is already unique, so only walk-ins need the unique index.
-- (If an admin edits slots later, two bookings could share a number; they still have different times.)
drop index if exists public.applicants_topic_kind_queue_uniq;
create unique index if not exists applicants_topic_walkin_queue_uniq
  on public.applicants (topic_id, queue_number) where queue_number is not null and visit_kind = 'walk_in';

create or replace function public.scheduled_number(p_slot uuid)
returns int
language sql
stable
set search_path = public
as $$
  select r.day * 100 + r.n
    from (
      select s.id, s.day,
             row_number() over (partition by i.topic_id, s.day order by s.start_time, i.name, i.id)::int as n
        from instructor_slots s
        join instructors i on i.id = s.instructor_id
       where s.kind = 'scheduled'
         and i.topic_id = (select i2.topic_id from instructor_slots s2 join instructors i2 on i2.id = s2.instructor_id where s2.id = p_slot)
    ) r
   where r.id = p_slot;
$$;
revoke all on function public.scheduled_number(uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.scheduled_number(uuid) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.scheduled_number(uuid) to service_role';
  end if;
end $$;

-- Renumber existing bookings.
update public.applicants
   set queue_number = public.scheduled_number(slot_id)
 where visit_kind = 'scheduled' and slot_id is not null;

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

  -- Give the walk-in number back (join_queue's update keeps the topic row locked until commit).
  update topics set queue_counter = queue_counter - 1 where id = p_topic_id;

  update applicants
     set slot_id = v_slot, visit_kind = 'scheduled', queue_number = scheduled_number(v_slot)
   where ticket_token = (v_res ->> 'token')::uuid;

  return v_res;
end;
$$;
