-- Keep scheduled numbers in step with the schedule automatically.
-- Whenever slots or instructors change, or a booking is moved to another slot,
-- every booking's number is recomputed from its slot (see scheduled_number in 0007).
-- Needs 0007. Safe to run more than once.

create or replace function public.renumber_scheduled()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update applicants
     set queue_number = scheduled_number(slot_id)
   where visit_kind = 'scheduled' and slot_id is not null
     and queue_number is distinct from scheduled_number(slot_id);
  return null;
end;
$$;

drop trigger if exists instructor_slots_renumber on public.instructor_slots;
create trigger instructor_slots_renumber
  after insert or update or delete on public.instructor_slots
  for each statement execute function public.renumber_scheduled();

drop trigger if exists instructors_renumber on public.instructors;
create trigger instructors_renumber
  after insert or update or delete on public.instructors
  for each statement execute function public.renumber_scheduled();

-- A booking moved to another slot gets that slot's number.
create or replace function public.applicant_slot_number()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.visit_kind = 'scheduled' and new.slot_id is not null then
    new.queue_number := scheduled_number(new.slot_id);
  end if;
  return new;
end;
$$;

drop trigger if exists applicants_slot_number on public.applicants;
create trigger applicants_slot_number
  before update of slot_id, visit_kind on public.applicants
  for each row execute function public.applicant_slot_number();

-- Catch up once now.
update public.applicants
   set queue_number = public.scheduled_number(slot_id)
 where visit_kind = 'scheduled' and slot_id is not null;
