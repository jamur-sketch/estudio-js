import type { Card, Entry } from "./types";
import { uid } from "./format";

export const PAYMENT_METHODS = [
  { key: "pix", label: "Pix" },
  { key: "credito", label: "Cartão de crédito" },
  { key: "debito", label: "Cartão de débito" },
  { key: "dinheiro", label: "Dinheiro" },
  { key: "boleto", label: "Boleto" },
  { key: "transferencia", label: "Transferência" },
  { key: "financiamento", label: "Financiamento / crediário" },
] as const;

export const paymentLabel = (key: string) => PAYMENT_METHODS.find((p) => p.key === key)?.label ?? "";
/** Qualquer forma pode ser parcelada (Pix parcelado, boleto, crediário…). */
export const allowsInstallments = (_key: string) => true;

/** Soma meses a uma data YYYY-MM-DD, mantendo o dia (ou o último dia do mês, se não existir). */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(ny, nm, 0).getDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export interface Purchase {
  kind: Entry["kind"];
  category: string;
  description: string;
  payment_method: string;
  total: number;
  installments: number;
  purchaseDate: string; // entra no DRE nesta data
  firstDue: string; // 1ª parcela sai do caixa nesta data
  card_id: string | null;
}

/** Gera uma linha por parcela. Centavos que sobram da divisão vão para a última parcela. */
export function buildInstallments(p: Purchase, groupId: string = uid()): Entry[] {
  const n = Math.max(1, Math.round(p.installments));
  const cents = Math.round(p.total * 100);
  const each = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => ({
    id: uid(),
    date: addMonths(p.firstDue, i),
    kind: p.kind,
    category: p.category,
    description: p.description,
    amount: (i === n - 1 ? cents - each * (n - 1) : each) / 100,
    payment_method: p.payment_method,
    installment: i + 1,
    installments: n,
    group_id: n > 1 ? groupId : null,
    competence_date: p.purchaseDate,
    card_id: p.payment_method === "credito" ? p.card_id : null,
  }));
}

/** Reconstrói a compra original a partir das parcelas (para editar). */
export function purchaseOf(entry: Entry, all: Entry[]): { purchase: Purchase; rows: Entry[] } {
  const rows = entry.group_id
    ? all.filter((e) => e.group_id === entry.group_id).sort((a, b) => a.installment - b.installment)
    : [entry];
  const first = rows[0];
  return {
    rows,
    purchase: {
      kind: first.kind,
      category: first.category,
      description: first.description,
      payment_method: first.payment_method ?? "",
      total: Math.round(rows.reduce((t, e) => t + e.amount, 0) * 100) / 100,
      installments: rows.length,
      purchaseDate: first.competence_date ?? first.date,
      firstDue: first.date,
      card_id: first.card_id ?? null,
    },
  };
}

/**
 * Vencimento da fatura em que cai uma compra no cartão.
 * Compra antes do dia de fechamento entra na fatura que fecha neste mês;
 * no dia do fechamento ou depois, na do mês seguinte. A fatura vence no
 * mesmo mês do fechamento se o vencimento for depois dele, senão no mês seguinte.
 */
export function cardDueDate(purchaseDate: string, card: Pick<Card, "closing_day" | "due_day">): string {
  const day = Number(purchaseDate.slice(8, 10));
  const closingMonth = addMonths(`${purchaseDate.slice(0, 7)}-01`, day >= card.closing_day ? 1 : 0);
  const dueMonth = addMonths(closingMonth, card.due_day > card.closing_day ? 0 : 1);
  return addMonths(`${dueMonth.slice(0, 7)}-${String(card.due_day).padStart(2, "0")}`, 0);
}
