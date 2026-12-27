-- Phase 4: calendar — appointments (site visits, calls, meetings, follow-ups).
-- Apply AFTER phase3 migration. Tenant isolation via broker_id + RLS.
-- Times stored as timestamptz; timezone column records entry zone (Asia/Kolkata).
create extension if not exists btree_gist;
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  listing_id uuid references public.listings(id) on delete set null,
  kind text not null default 'site_visit' check (kind in ('site_visit','call','meeting','follow_up')),
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled','no_show')),
  title text not null, starts_at timestamptz not null, ends_at timestamptz not null,
  timezone text not null default 'Asia/Kolkata',
  location text not null default '', notes text not null default '',
  reminder_minutes int check (reminder_minutes is null or reminder_minutes >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- No double-booking: same broker cannot have overlapping SCHEDULED appointments.
  exclude using gist (broker_id with =, tstzrange(starts_at, ends_at) with &&)
    where (status = 'scheduled'));
create index if not exists appointments_broker_start_idx on public.appointments(broker_id, starts_at);
create index if not exists appointments_lead_idx on public.appointments(broker_id, lead_id, starts_at);
alter table public.appointments enable row level security;
drop policy if exists "own appointments select" on public.appointments;
create policy "own appointments select" on public.appointments for select using (broker_id = public.current_broker_id());
drop policy if exists "own appointments insert" on public.appointments;
create policy "own appointments insert" on public.appointments for insert with check (broker_id = public.current_broker_id());
drop policy if exists "own appointments update" on public.appointments;
create policy "own appointments update" on public.appointments for update using (broker_id = public.current_broker_id()) with check (broker_id = public.current_broker_id());
drop policy if exists "own appointments delete" on public.appointments;
create policy "own appointments delete" on public.appointments for delete using (broker_id = public.current_broker_id());
