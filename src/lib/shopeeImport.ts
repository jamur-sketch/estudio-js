import { parseDate, parseNumber } from "./format";
import { feesFor, shopeeFees } from "./calc";
import type { Product, Settings } from "./types";

/**
 * Importação da planilha de pedidos da Shopee (Central do Vendedor > Meus Pedidos > Exportar).
 * Os nomes das colunas mudam de tempos em tempos, então detectamos por apelidos
 * e o usuário pode corrigir o mapeamento na tela.
 */

export type FieldKey =
  | "order_id"
  | "status"
  | "date"
  | "sku"
  | "name"
  | "variation"
  | "quantity"
  | "unit_price"
  | "subtotal"
  | "fee_commission"
  | "fee_service"
  | "fee_transaction"
  | "shipping";

export const FIELDS: { key: FieldKey; label: string; required?: boolean; aliases: string[] }[] = [
  { key: "order_id", label: "ID do pedido", required: true, aliases: ["id do pedido", "nº do pedido", "numero do pedido", "order id", "order sn"] },
  { key: "status", label: "Status", aliases: ["status do pedido", "order status", "status"] },
  { key: "date", label: "Data", required: true, aliases: ["data de criação do pedido", "data de criacao do pedido", "order creation date", "hora do pagamento do pedido", "data do pedido", "data"] },
  { key: "sku", label: "SKU", aliases: ["nº de referência do sku principal", "número de referência sku", "numero de referencia sku", "sku de referência", "parent sku reference no.", "sku reference no.", "sku"] },
  { key: "name", label: "Nome do produto", required: true, aliases: ["nome do produto", "product name", "produto"] },
  { key: "variation", label: "Variação", aliases: ["nome da variação", "nome da variacao", "variation name", "variação"] },
  { key: "quantity", label: "Quantidade", required: true, aliases: ["quantidade", "quantity", "qtd"] },
  { key: "unit_price", label: "Preço unitário", aliases: ["preço acordado", "preco acordado", "deal price", "preço de venda", "preço"] },
  { key: "subtotal", label: "Subtotal do item", aliases: ["subtotal do produto", "product subtotal", "valor total do produto"] },
  { key: "fee_commission", label: "Taxa de comissão", aliases: ["taxa de comissão", "taxa de comissao", "commission fee"] },
  { key: "fee_service", label: "Taxa de serviço", aliases: ["taxa de serviço", "taxa de servico", "service fee"] },
  { key: "fee_transaction", label: "Taxa de transação", aliases: ["taxa de transação", "taxa de transacao", "transaction fee"] },
  { key: "shipping", label: "Frete pago pelo vendedor", aliases: ["frete pago pelo vendedor", "taxa de envio paga pelo vendedor", "seller paid shipping fee"] },
];

export type Mapping = Partial<Record<FieldKey, number>>;

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Acha a linha de cabeçalho: entre as primeiras linhas, a que mais reconhece colunas. */
export function findHeaderRow(rows: unknown[][]): number {
  let best = 0;
  let bestScore = 0;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const score = Object.keys(autoMap(rows[i])).length;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

export function autoMap(headers: unknown[]): Mapping {
  const h = headers.map(norm);
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const f of FIELDS) {
    for (const alias of f.aliases.map(norm)) {
      // primeiro igualdade exata, depois "começa com"
      let idx = h.findIndex((x, i) => !used.has(i) && x === alias);
      if (idx < 0) idx = h.findIndex((x, i) => !used.has(i) && x.startsWith(alias));
      if (idx >= 0) {
        mapping[f.key] = idx;
        used.add(idx);
        break;
      }
    }
  }
  return mapping;
}

export interface ImportRow {
  key: string; // order_id + item, para não importar duas vezes
  order_id: string;
  date: string;
  status: string;
  cancelled: boolean;
  sku: string;
  name: string;
  quantity: number;
  gross: number;
  fees: number;
  feesEstimated: boolean;
  shipping: number;
  product_id: string | null;
}

export function buildRows(
  rows: unknown[][],
  headerRow: number,
  mapping: Mapping,
  products: Product[],
  settings: Settings,
): ImportRow[] {
  const get = (r: unknown[], k: FieldKey) => (mapping[k] != null ? r[mapping[k]!] : undefined);
  const hasFees = mapping.fee_commission != null || mapping.fee_service != null || mapping.fee_transaction != null;

  const items = rows
    .slice(headerRow + 1)
    .filter((r) => r.some((c) => c != null && String(c).trim() !== ""))
    .map((r) => {
      const quantity = parseNumber(get(r, "quantity")) || 1;
      const unit = parseNumber(get(r, "unit_price"));
      const subtotal = parseNumber(get(r, "subtotal"));
      const gross = subtotal || unit * quantity;
      const name = [get(r, "name"), get(r, "variation")].filter((x) => x != null && String(x).trim()).join(" — ");
      const status = String(get(r, "status") ?? "");
      return {
        order_id: String(get(r, "order_id") ?? "").trim(),
        date: parseDate(get(r, "date")) ?? "",
        status,
        cancelled: /cancel|devolv|reembols/.test(norm(status)),
        sku: String(get(r, "sku") ?? "").trim(),
        name,
        quantity,
        gross,
        orderFees:
          parseNumber(get(r, "fee_commission")) + parseNumber(get(r, "fee_service")) + parseNumber(get(r, "fee_transaction")),
        orderShipping: parseNumber(get(r, "shipping")),
      };
    })
    .filter((x) => x.order_id);

  // Na exportação da Shopee as taxas e o frete são do pedido inteiro e se repetem em cada item.
  // Contamos uma vez por pedido e dividimos entre os itens pelo valor.
  const byOrder = new Map<string, typeof items>();
  for (const it of items) byOrder.set(it.order_id, [...(byOrder.get(it.order_id) ?? []), it]);

  const out: ImportRow[] = [];
  for (const [orderId, its] of byOrder) {
    const orderGross = its.reduce((t, x) => t + x.gross, 0);
    const orderFees = Math.abs(its[0].orderFees);
    const orderShipping = Math.abs(its[0].orderShipping);
    its.forEach((it, i) => {
      const share = orderGross > 0 ? it.gross / orderGross : 1 / its.length;
      let fees = orderFees * share;
      let feesEstimated = false;
      if (!hasFees) {
        const f = shopeeFees(settings);
        const perUnit = feesFor(it.quantity > 0 ? it.gross / it.quantity : it.gross, { ...f, taxPct: 0 }).total;
        fees = perUnit * it.quantity;
        feesEstimated = true;
      }
      out.push({
        key: `${orderId}#${it.sku || it.name}#${i}`,
        order_id: orderId,
        date: it.date,
        status: it.status,
        cancelled: it.cancelled,
        sku: it.sku,
        name: it.name,
        quantity: it.quantity,
        gross: Math.round(it.gross * 100) / 100,
        fees: Math.round(fees * 100) / 100,
        feesEstimated,
        shipping: Math.round(orderShipping * share * 100) / 100,
        product_id: matchProduct(it.sku, it.name, products),
      });
    });
  }
  return out;
}

export function matchProduct(sku: string, name: string, products: Product[]): string | null {
  const s = norm(sku);
  if (s) {
    const bySku = products.find((p) => p.sku && norm(p.sku) === s);
    if (bySku) return bySku.id;
  }
  const n = norm(name);
  const byName = products.find((p) => norm(p.name) && n.includes(norm(p.name)));
  return byName?.id ?? null;
}

/** CSV simples (separador ; ou ,) para quem exportar em CSV. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
