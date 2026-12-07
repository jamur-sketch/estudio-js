-- Estoque de filamento: compras/ajustes em gramas e consumo registrado nas impressões.
-- Pode rodar mais de uma vez.

create table if not exists public.material_moves (
  id uuid primary key,
  date date not null,
  material_id uuid not null references public.materials (id) on delete cascade,
  kind text not null check (kind in ('compra', 'ajuste')),
  grams numeric not null,
  price_per_kg numeric not null default 0,
  entry_group_id uuid,
  notes text not null default ''
);
create index if not exists material_moves_material_idx on public.material_moves (material_id);
create index if not exists material_moves_group_idx on public.material_moves (entry_group_id);

alter table public.material_moves enable row level security;
drop policy if exists "membros acessam" on public.material_moves;
create policy "membros acessam" on public.material_moves for all using (public.is_member()) with check (public.is_member());

alter table public.movements add column if not exists material_id uuid references public.materials (id) on delete set null;
alter table public.movements add column if not exists grams numeric;

notify pgrst, 'reload schema';
