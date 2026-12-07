-- Let applicants pick their mentor when booking a scheduled time, switched on per topic in admin.
-- topics.choose_mentor = false keeps today's behaviour (first free instructor at that time).
-- join_queue_scheduled_mentor is join_queue_scheduled with one more argument: the instructor
-- picked (null = any). The old function stays, so the live site keeps working.
-- Safe to run more than once.

alter table public.topics
  add column if not exists choose_mentor boolean not null default false;

create or replace function public.join_queue_scheduled_mentor(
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
  p_start time,
  p_instructor uuid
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
     and (p_instructor is null or i.id = p_instructor)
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

revoke all on function public.join_queue_scheduled_mentor(text, text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, smallint, time, uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.join_queue_scheduled_mentor(text, text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, smallint, time, uuid) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.join_queue_scheduled_mentor(text, text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, smallint, time, uuid) to service_role';
  end if;
end $$;

notify pgrst, 'reload schema';
