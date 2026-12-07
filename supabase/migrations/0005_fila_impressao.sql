-- Fila de impressão e estoque mínimo dos produtos. Pode rodar mais de uma vez.

alter table public.products add column if not exists min_stock int not null default 0;

create table if not exists public.queue (
  id uuid primary key,
  created_at date not null,
  product_id uuid not null references public.products (id) on delete cascade,
  quantity int not null check (quantity > 0),
  due_date date,
  order_ref text not null default '',
  notes text not null default '',
  status text not null default 'pendente' check (status in ('pendente', 'imprimindo', 'concluida', 'cancelada')),
  position int not null default 0,
  movement_id uuid references public.movements (id) on delete set null,
  done_at date
);
create index if not exists queue_status_idx on public.queue (status);

alter table public.queue enable row level security;
drop policy if exists "membros acessam" on public.queue;
create policy "membros acessam" on public.queue for all using (public.is_member()) with check (public.is_member());

notify pgrst, 'reload schema';

select to_regclass('public.queue') as tabela_criada;
