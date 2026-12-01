-- Newer Supabase projects don't grant table access to the API roles by default.
-- The server uses the service role, so give it access to the app's tables.
-- (anon and authenticated stay without access.)
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
