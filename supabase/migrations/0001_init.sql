-- Estúdio JS: estrutura inicial
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run.

-- ---------------------------------------------------------------------------
-- Quem pode acessar: só os membros da empresa (você e sua esposa).
-- O PRIMEIRO usuário que criar conta vira membro automaticamente.
-- Para liberar outra pessoa depois que ela criar a conta:
--   insert into public.members (user_id)
--   select id from auth.users where email = 'email-dela@exemplo.com';
-- ---------------------------------------------------------------------------

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.members where user_id = auth.uid());
$$;

create or replace function public.bootstrap_first_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  lock table public.members in exclusive mode;
  if not exists (select 1 from public.members) then
    insert into public.members (user_id) values (new.id);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created_bootstrap
  after insert on auth.users
  for each row execute function public.bootstrap_first_member();

alter table public.members enable row level security;
create policy "membros veem membros" on public.members for select using (public.is_member());

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table public.settings (
  id int primary key default 1 check (id = 1),
  kwh_price numeric not null default 0.9,
  labor_per_hour numeric not null default 20,
  failure_rate_pct numeric not null default 5,
  shopee_commission_pct numeric not null default 20,
  shopee_commission_cap numeric not null default 100,
  shopee_fixed_fee numeric not null default 4,
  tax_pct numeric not null default 0,
  target_margin_pct numeric not null default 30
);

create table public.printers (
  id uuid primary key,
  name text not null,
  power_w numeric not null default 0,
  price numeric not null default 0,
  life_hours numeric not null default 5000,
  maintenance_per_hour numeric not null default 0,
  active boolean not null default true
);

create table public.materials (
  id uuid primary key,
  name text not null,
  kind text not null default 'PLA',
  color text not null default '',
  price_per_kg numeric not null default 0,
  active boolean not null default true
);

create table public.packagings (
  id uuid primary key,
  name text not null,
  unit_cost numeric not null default 0,
  active boolean not null default true
);

create table public.products (
  id uuid primary key,
  name text not null,
  sku text not null default '',
  printer_id uuid references public.printers (id) on delete set null,
  material_id uuid references public.materials (id) on delete set null,
  grams numeric not null default 0,
  print_hours numeric not null default 0,
  units_per_print int not null default 1 check (units_per_print >= 1),
  labor_minutes numeric not null default 0,
  packaging_id uuid references public.packagings (id) on delete set null,
  other_costs numeric not null default 0,
  sale_price numeric not null default 0,
  active boolean not null default true,
  notes text not null default ''
);

create table public.movements (
  id uuid primary key,
  date date not null,
  product_id uuid not null references public.products (id) on delete restrict,
  kind text not null check (kind in ('producao', 'ajuste')),
  quantity int not null,
  unit_cost numeric not null default 0,
  notes text not null default ''
);
create index on public.movements (product_id);

create table public.sales (
  id uuid primary key,
  date date not null,
  channel text not null check (channel in ('shopee', 'direta', 'outro')),
  order_id text not null default '',
  product_id uuid references public.products (id) on delete restrict,
  description text not null default '',
  quantity int not null default 1,
  gross numeric not null default 0,
  fees numeric not null default 0,
  shipping numeric not null default 0,
  unit_cost numeric not null default 0,
  status text not null default 'concluida' check (status in ('concluida', 'cancelada'))
);
create index on public.sales (date);
create index on public.sales (product_id);

create table public.entries (
  id uuid primary key,
  date date not null,
  kind text not null check (kind in ('despesa', 'receita')),
  category text not null,
  description text not null default '',
  amount numeric not null check (amount >= 0)
);
create index on public.entries (date);

-- ---------------------------------------------------------------------------
-- Segurança: só membros leem e escrevem
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['settings','printers','materials','packagings','products','movements','sales','entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "membros acessam" on public.%I for all using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

insert into public.settings (id) values (1);
