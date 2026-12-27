-- Data API grants: tables created via SQL are not automatically exposed to
-- Supabase's Data API (PostgREST) on new projects. Without these grants,
-- authenticated requests fail with permission errors even though RLS
-- policies exist. RLS still restricts every row to the owning broker.
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant select on public.public_listings to anon;

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant execute on functions to authenticated, service_role;
