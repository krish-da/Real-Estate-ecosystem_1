-- Phase 3: CRM — clients, leads, client requirements, activities, tasks.
-- Apply AFTER phase1_2 migration. Tenant isolation via broker_id + RLS on every table.
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  name text not null, phone text not null default '', email text not null default '',
  notes text not null default '', created_at timestamptz not null default now());
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  source text not null default 'manual' check (source in ('whatsapp','ads','portal','website','manual')),
  stage text not null default 'new' check (stage in ('new','contacted','qualified','visit_booked','negotiation','won','lost')),
  notes text not null default '', last_contacted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.client_requirements (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  type text not null check (type in ('buy','rent')),
  budget_min bigint not null default 0, budget_max bigint not null default 0,
  areas text[] not null default '{}', bhk int check (bhk between 1 and 10),
  furnishing text not null default 'any' check (furnishing in ('any','unfurnished','semi','fully')),
  timeline text not null default 'just_exploring' check (timeline in ('immediate','1_month','3_months','6_months','just_exploring')),
  loan_status text not null default 'unknown' check (loan_status in ('pre_approved','applied','not_started','cash_buyer','unknown')),
  notes text not null default '', created_at timestamptz not null default now());
create table if not exists public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  kind text not null default 'note' check (kind in ('note','stage_change','call','message','system')),
  body text not null, created_at timestamptz not null default now());
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  title text not null, due_date date not null,
  status text not null default 'open' check (status in ('open','done')),
  created_at timestamptz not null default now());
create index if not exists clients_broker_idx on public.clients(broker_id);
create index if not exists leads_broker_stage_idx on public.leads(broker_id, stage);
create index if not exists req_client_idx on public.client_requirements(broker_id, client_id, created_at desc);
create index if not exists activities_lead_idx on public.lead_activities(broker_id, lead_id, created_at desc);
create index if not exists tasks_broker_due_idx on public.tasks(broker_id, status, due_date);
-- RLS: own-broker-only on every CRM table, all operations.
do $$
declare t text;
begin
  foreach t in array array['clients','leads','client_requirements','lead_activities','tasks'] loop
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
