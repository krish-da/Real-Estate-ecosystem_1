-- Phase 6: conversational booking + matching delivery.
-- Apply AFTER phase5 migration. Tenant isolation via broker_id + RLS.
-- Conversation booking state (stage, offered listing ids, offered slots,
-- selected listing, appointment id, expiry) is stored as jsonb on the
-- conversation; every offer is also logged in booking_offers for audit.
alter table public.conversations
  add column if not exists booking_state jsonb;
-- Exact location is customer-visible ONLY when the broker opts in.
-- Default: cards/confirmations show area + city only; owner fields stay private.
alter table public.listings
  add column if not exists public_location text not null default '',
  add column if not exists location_is_public boolean not null default false;
create table if not exists public.booking_offers (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  kind text not null check (kind in ('listing_cards','slot_options','booked','rescheduled','cancelled')),
  offered_listing_ids jsonb not null default '[]'::jsonb,
  offered_slots jsonb not null default '[]'::jsonb,
  expires_at timestamptz,
  created_at timestamptz not null default now());
create index if not exists booking_offers_broker_idx
  on public.booking_offers(broker_id, created_at desc);
create index if not exists booking_offers_conv_idx
  on public.booking_offers(broker_id, conversation_id, created_at);
alter table public.booking_offers enable row level security;
do $$
begin
  execute 'drop policy if exists "own booking_offers select" on public.booking_offers';
  execute 'create policy "own booking_offers select" on public.booking_offers for select using (broker_id = public.current_broker_id())';
  execute 'drop policy if exists "own booking_offers insert" on public.booking_offers';
  execute 'create policy "own booking_offers insert" on public.booking_offers for insert with check (broker_id = public.current_broker_id())';
  execute 'drop policy if exists "own booking_offers update" on public.booking_offers';
  execute 'create policy "own booking_offers update" on public.booking_offers for update using (broker_id = public.current_broker_id()) with check (broker_id = public.current_broker_id())';
  execute 'drop policy if exists "own booking_offers delete" on public.booking_offers';
  execute 'create policy "own booking_offers delete" on public.booking_offers for delete using (broker_id = public.current_broker_id())';
end $$;
-- agent_runs may now also record booking/matcher agents.
alter table public.agent_runs drop constraint if exists agent_runs_agent_check;
alter table public.agent_runs add constraint agent_runs_agent_check
  check (agent in ('responder','qualifier','orchestrator','booking','matcher'));
-- Webhook (service role) reads/writes booking_state + appointments server-side;
-- RLS above protects broker-facing access. No secrets stored in these tables.
