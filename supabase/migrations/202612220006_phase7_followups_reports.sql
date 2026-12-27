-- Phase 7: follow-ups + owner reports. Apply AFTER phase6 migration.
-- followups = job queue (one row per scheduled outbound touch).
-- dedupe_key unique => planner + cron runs are idempotent, no double-send.
create table if not exists public.followups (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  listing_id uuid references public.listings(id) on delete set null,
  kind text not null check (kind in ('nudge_day1','nudge_day3','nudge_day7',
    'visit_reminder_1d','visit_reminder_1h','post_visit','no_show','reactivation')),
  status text not null default 'scheduled'
    check (status in ('scheduled','sent','cancelled','suppressed','failed')),
  due_at timestamptz not null,
  sent_at timestamptz,
  language text not null default 'en' check (language in ('en','hinglish')),
  body text not null default '',
  dedupe_key text not null unique,
  reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index if not exists followups_due_idx on public.followups(status, due_at);
create index if not exists followups_broker_idx on public.followups(broker_id, status, due_at);
create index if not exists followups_lead_idx on public.followups(broker_id, lead_id, created_at);
create table if not exists public.owner_reports (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  kind text not null check (kind in ('daily','weekly')),
  period_key text not null,
  metrics jsonb not null default '{}'::jsonb,
  whatsapp_text text not null default '',
  summary_source text not null default 'deterministic'
    check (summary_source in ('deterministic','llm')),
  generated_at timestamptz not null default now(),
  unique (broker_id, kind, period_key));
create index if not exists owner_reports_broker_idx
  on public.owner_reports(broker_id, generated_at desc);
alter table public.followups enable row level security;
alter table public.owner_reports enable row level security;
do $$
declare t text;
begin
  foreach t in array array['followups','owner_reports'] loop
    execute format('drop policy if exists "own %s select" on public.%I', t, t);
    execute format('create policy "own %s select" on public.%I for select using (broker_id = public.current_broker_id())', t, t);
    execute format('drop policy if exists "own %s insert" on public.%I', t, t);
    execute format('create policy "own %s insert" on public.%I for insert with check (broker_id = public.current_broker_id())', t, t);
    execute format('drop policy if exists "own %s update" on public.%I', t, t);
    execute format('create policy "own %s update" on public.%I for update using (broker_id = public.current_broker_id()) with check (broker_id = public.current_broker_id())', t, t);
    execute format('drop policy if exists "own %s delete" on public.%I', t, t);
    execute format('create policy "own %s delete" on public.%I for delete using (broker_id = public.current_broker_id())', t, t);
  end loop;
end $$;
-- agent_runs may now also record followup/manager agents.
alter table public.agent_runs drop constraint if exists agent_runs_agent_check;
alter table public.agent_runs add constraint agent_runs_agent_check
  check (agent in ('responder','qualifier','orchestrator','booking','matcher','followup','manager'));
-- Cron worker uses service role server-side (bypasses RLS) after CRON_SECRET
-- check; broker-facing access stays RLS-isolated. No secrets in these tables.
