-- Cartões de crédito e qual cartão pagou cada despesa.

create table public.cards (
  id uuid primary key,
  name text not null,
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  active boolean not null default true
);

alter table public.cards enable row level security;
create policy "membros acessam" on public.cards for all using (public.is_member()) with check (public.is_member());

alter table public.entries
  add column card_id uuid references public.cards (id) on delete set null;
