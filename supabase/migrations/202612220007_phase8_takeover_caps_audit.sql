-- Phase 8: human takeover, usage caps, audit views. Apply AFTER phase7.
-- No secrets in these tables. RLS keeps every broker's ops data isolated.
alter table public.conversations add column if not exists takeover_reason text;
alter table public.conversations add column if not exists takeover_at timestamptz;
alter table public.conversations add column if not exists takeover_by text;
alter table public.messages add column if not exists origin text
  check (origin in ('responder','followup','manual','system','template_ack'));
alter table public.agent_runs add column if not exists model text;
alter table public.agent_runs add column if not exists tokens_in integer not null default 0;
alter table public.agent_runs add column if not exists tokens_out integer not null default 0;
alter table public.agent_runs add column if not exists cost_inr numeric not null default 0;
alter table public.agent_runs add column if not exists latency_ms integer;
alter table public.agent_runs add column if not exists input_summary text;
alter table public.agent_runs add column if not exists output_summary text;
alter table public.agent_runs add column if not exists tool_actions jsonb not null default '[]'::jsonb;

create table if not exists public.broker_settings (
  broker_id uuid primary key references public.brokers(id) on delete cascade,
  plan text not null default 'pilot' check (plan in ('pilot','growth')),
  caps jsonb not null default '{}'::jsonb,
  profile jsonb not null default '{}'::jsonb,
  working_hours jsonb not null default '{}'::jsonb,
  takeover jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now());
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  kind text not null check (kind in ('agent_reply','followup_send','whatsapp_message','llm_call','manual_send')),
  quantity integer not null default 1,
  tokens integer not null default 0,
  cost_inr numeric not null default 0,
  lead_id uuid references public.leads(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now());
create index if not exists usage_events_broker_idx
  on public.usage_events(broker_id, kind, created_at desc);
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  actor text not null check (actor in ('agent','broker','system')),
  action text not null,
  entity_type text not null default '',
  entity_id text not null default '',
  lead_id uuid references public.leads(id) on delete set null,
  summary text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now());
create index if not exists audit_events_broker_idx
  on public.audit_events(broker_id, created_at desc);
create index if not exists audit_events_lead_idx
  on public.audit_events(broker_id, lead_id, created_at desc);
create table if not exists public.escalations (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  trigger text not null,
  reason text not null default '',
  priority text not null default 'normal' check (priority in ('normal','high','urgent')),
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  sla_minutes integer not null default 30,
  created_at timestamptz not null default now(),
  resolved_at timestamptz);
create index if not exists escalations_broker_idx
  on public.escalations(broker_id, status, created_at desc);
-- One open escalation per broker+lead+trigger (idempotent auto-escalation).
create unique index if not exists escalations_open_unique
  on public.escalations(broker_id, lead_id, trigger) where status <> 'resolved';

alter table public.broker_settings enable row level security;
alter table public.usage_events enable row level security;
alter table public.audit_events enable row level security;
alter table public.escalations enable row level security;
do $$
declare t text;
begin
  foreach t in array array['broker_settings','usage_events','audit_events','escalations'] loop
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
-- Audit rows are append-only for brokers in the app; service role (webhook/cron)
-- writes server-side after secret checks. Owner-private fields and secrets must
-- never be written to audit_events (app sanitizes before insert).
