-- Forma de pagamento e parcelamento nas despesas/receitas.
-- Cada parcela é uma linha: `date` = vencimento (caixa), `competence_date` = data da compra (DRE).

alter table public.entries
  add column payment_method text not null default '',
  add column installment int not null default 1,
  add column installments int not null default 1 check (installments >= 1),
  add column group_id uuid,
  add column competence_date date;

create index on public.entries (group_id);
