-- Phase 1–2: broker workspaces, profiles, listings, tenant isolation (RLS), photo storage.
-- Apply in Supabase SQL editor or via Supabase CLI: supabase db push
create extension if not exists pgcrypto;

create table if not exists public.brokers (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  city text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  broker_id uuid not null references public.brokers(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'owner' check (role in ('owner','staff')),
  created_at timestamptz not null default now()
);

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  title text not null,
  type text not null check (type in ('buy','rent')),
  area text not null,
  city text not null default '',
  bhk int not null check (bhk between 1 and 10),
  price_inr bigint not null check (price_inr > 0),
  furnishing text not null default 'semi' check (furnishing in ('unfurnished','semi','fully')),
  availability text not null default 'available' check (availability in ('available','on_hold','sold','rented')),
  description text not null default '',
  photo_url text not null default '',
  -- PRIVATE owner fields: broker-only. Never select these in client-facing queries/views.
  owner_name text not null default '',
  owner_phone text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists listings_broker_idx on public.listings(broker_id);
create index if not exists listings_match_idx on public.listings(broker_id, type, area, bhk, availability);

-- Helper: broker_id of the logged-in user
create or replace function public.current_broker_id() returns uuid
language sql stable security definer set search_path = public as $$
  select broker_id from public.profiles where id = auth.uid()
$$;

-- Create a broker workspace for a newly signed-up user (called via RPC after sign-up)
create or replace function public.create_broker_workspace(p_business_name text, p_full_name text, p_city text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_broker uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    return (select broker_id from public.profiles where id = auth.uid());
  end if;
  insert into public.brokers(business_name, city) values (p_business_name, coalesce(p_city,'')) returning id into v_broker;
  insert into public.profiles(id, broker_id, full_name, role) values (auth.uid(), v_broker, coalesce(p_full_name,''), 'owner');
  return v_broker;
end $$;

alter table public.brokers enable row level security;
alter table public.profiles enable row level security;
alter table public.listings enable row level security;

-- Tenant isolation: a broker can only touch rows with their own broker_id.
drop policy if exists "own broker row" on public.brokers;
create policy "own broker row" on public.brokers for all
  using (id = public.current_broker_id()) with check (id = public.current_broker_id());

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid());

drop policy if exists "own listings select" on public.listings;
create policy "own listings select" on public.listings for select
  using (broker_id = public.current_broker_id());
drop policy if exists "own listings insert" on public.listings;
create policy "own listings insert" on public.listings for insert
  with check (broker_id = public.current_broker_id());
drop policy if exists "own listings update" on public.listings;
create policy "own listings update" on public.listings for update
  using (broker_id = public.current_broker_id()) with check (broker_id = public.current_broker_id());
drop policy if exists "own listings delete" on public.listings;
create policy "own listings delete" on public.listings for delete
  using (broker_id = public.current_broker_id());

-- Client-facing view WITHOUT private owner fields (for later matching/lead flows).
create or replace view public.public_listings as
  select id, broker_id, title, type, area, city, bhk, price_inr, furnishing,
         availability, description, photo_url, created_at, updated_at
  from public.listings;

-- Photo storage: private bucket, each broker only inside their own folder <broker_id>/...
insert into storage.buckets (id, name, public) values ('listing-photos','listing-photos', false)
on conflict (id) do nothing;

drop policy if exists "own listing photos read" on storage.objects;
create policy "own listing photos read" on storage.objects for select
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = public.current_broker_id()::text);
drop policy if exists "own listing photos write" on storage.objects;
create policy "own listing photos write" on storage.objects for insert
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = public.current_broker_id()::text);
drop policy if exists "own listing photos update" on storage.objects;
create policy "own listing photos update" on storage.objects for update
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = public.current_broker_id()::text);
drop policy if exists "own listing photos delete" on storage.objects;
create policy "own listing photos delete" on storage.objects for delete
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = public.current_broker_id()::text);
