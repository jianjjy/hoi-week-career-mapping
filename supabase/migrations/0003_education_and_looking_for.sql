-- Adds "last education" and "what are you looking for" to the registration form.
-- submit_registration (v1) stays so the site keeps working until the new code is deployed.
alter table public.applicants
  add column if not exists education text,
  add column if not exists looking_for text;

create or replace function public.submit_registration_v2(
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
    email, full_name, phone, education, looking_for, institution, major, study_year, career_goals,
    skills, linkedin_url, motivation, topic_id, instructor_id, slot_start,
    cv_path, portfolio_path, portfolio_url, language
  ) values (
    v_email, p_full_name, p_phone, p_education, p_looking_for, p_institution, p_major, p_study_year, p_career_goals,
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

revoke all on function public.submit_registration_v2(text, text, text, text, text, text, text, text, text, text, text, text, uuid, timestamptz, text, text, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.submit_registration_v2(text, text, text, text, text, text, text, text, text, text, text, text, uuid, timestamptz, text, text, text, text) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.submit_registration_v2(text, text, text, text, text, text, text, text, text, text, text, text, uuid, timestamptz, text, text, text, text) to service_role';
  end if;
end $$;
