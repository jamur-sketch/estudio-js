-- Canal de venda do produto (define as taxas da precificação). Pode rodar mais de uma vez.
alter table public.products add column if not exists channel text not null default 'shopee';
alter table public.products drop constraint if exists products_channel_check;
alter table public.products add constraint products_channel_check check (channel in ('shopee', 'direta', 'ambos'));
notify pgrst, 'reload schema';

-- Reserva para falhas por produto (vazio = usa a taxa das Configurações).
alter table public.products add column if not exists failure_rate_pct numeric;
notify pgrst, 'reload schema';
