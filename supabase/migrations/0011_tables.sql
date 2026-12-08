-- Physical tables (Meja 1-4) per event day: the admin picks which instructor sits at each table.
-- Additive only. The board (/board) shows one card per table; tickets and "it's your turn"
-- notifications say "Meja N". Server code reads/writes this with the service role, so RLS has no policies.

create table if not exists public.event_tables (
  day smallint not null check (day in (1, 2)),
  table_no smallint not null check (table_no between 1 and 4),
  instructor_id uuid references public.instructors (id) on delete set null,
  primary key (day, table_no)
);
alter table public.event_tables enable row level security;

-- One table per instructor per day.
create unique index if not exists event_tables_instructor_day_uniq
  on public.event_tables (day, instructor_id) where instructor_id is not null;

-- Start with empty tables 1-4 on both days.
insert into public.event_tables (day, table_no)
select d, t from generate_series(1, 2) d, generate_series(1, 4) t
on conflict do nothing;
