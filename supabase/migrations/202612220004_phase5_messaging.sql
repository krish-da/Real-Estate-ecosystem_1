-- Phase 5: WhatsApp conversations, messages, agent runs, broker WhatsApp config.
-- Apply AFTER phase4 migration. Tenant isolation via broker_id + RLS everywhere.
-- No secrets stored here: access tokens live in server env vars only.
create table if not exists public.broker_whatsapp_config (
  broker_id uuid primary key references public.brokers(id) on delete cascade,
  phone_number_id text not null default '', display_phone text not null default '',
  waba_id text not null default '', agent_enabled boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists wa_config_phone_idx
  on public.broker_whatsapp_config(phone_number_id) where phone_number_id <> '';
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  channel text not null default 'whatsapp' check (channel in ('whatsapp')),
  customer_phone text not null default '',
  human_takeover boolean not null default false,
  opted_out boolean not null default false,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now());
create unique index if not exists conversations_lead_idx on public.conversations(broker_id, lead_id);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  direction text not null check (direction in ('inbound','outbound')),
  sender text not null check (sender in ('customer','agent','human','system')),
  body text not null,
  status text not null default 'received'
    check (status in ('received','simulated','queued','sent','failed')),
  external_id text not null default '',
  created_at timestamptz not null default now());
create unique index if not exists messages_external_idx
  on public.messages(external_id) where external_id <> '';
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  agent text not null check (agent in ('responder','qualifier','orchestrator')),
  status text not null check (status in ('ok','paused_takeover','opted_out','handoff','capped','error')),
  summary text not null default '', created_at timestamptz not null default now());
create index if not exists conversations_broker_idx on public.conversations(broker_id, last_message_at desc);
create index if not exists messages_conv_idx on public.messages(broker_id, conversation_id, created_at);
create index if not exists agent_runs_broker_idx on public.agent_runs(broker_id, created_at desc);
do $$
declare t text;
begin
  foreach t in array array['broker_whatsapp_config','conversations','messages','agent_runs'] loop
    execute format('alter table public.%I enable row level security', t);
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
-- Webhook (service role) maps phone_number_id -> broker via broker_whatsapp_config,
-- bypassing RLS with SUPABASE_SERVICE_ROLE_KEY on the server only.
