import type { Db, Entry, Material, Movement, Product, QueueItem, Sale, Settings, ProductChannel } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Custo de uma peça
// ---------------------------------------------------------------------------

export interface CostBreakdown {
  filament: number;
  energy: number;
  machine: number; // depreciação da impressora
  maintenance: number;
  failures: number; // reserva para impressões perdidas
  failureRatePct: number;
  packaging: number;
  other: number;
  /** Custo de produção: o que vai para o estoque e vira CMV quando vende. */
  production: number;
  /** Seu trabalho. Entra no preço, mas não no valor do estoque. */
  labor: number;
  /** production + labor: base da precificação. */
  total: number;
}

/** Taxa de falhas do produto (a própria, se tiver) em %. */
export function failureRate(p: Pick<Product, "failure_rate_pct">, s: Settings) {
  return p.failure_rate_pct ?? s.failure_rate_pct ?? 0;
}

export function productCost(
  p: Product,
  db: Pick<Db, "settings" | "printers" | "materials" | "packagings">,
): CostBreakdown {
  const s = db.settings;
  const printer = db.printers.find((x) => x.id === p.printer_id);
  const material = db.materials.find((x) => x.id === p.material_id);
  const pack = db.packagings.find((x) => x.id === p.packaging_id);
  const units = Math.max(1, p.units_per_print || 1);
  const hours = p.print_hours || 0;

  const filament = ((p.grams || 0) / 1000) * (material?.price_per_kg || 0) / units;
  const energy = ((printer?.power_w || 0) / 1000) * hours * (s.kwh_price || 0) / units;
  const machine =
    printer && printer.life_hours > 0 ? (printer.price / printer.life_hours) * hours / units : 0;
  const maintenance = (printer?.maintenance_per_hour || 0) * hours / units;
  const printing = filament + energy + machine + maintenance;
  const failures = printing * (failureRate(p, s) / 100);
  const packaging = pack?.unit_cost || 0;
  const other = p.other_costs || 0;
  const production = printing + failures + packaging + other;
  const labor = (s.labor_per_hour || 0) * ((p.labor_minutes || 0) / 60);

  return {
    filament,
    energy,
    machine,
    maintenance,
    failures,
    failureRatePct: failureRate(p, s),
    packaging,
    other,
    production,
    labor,
    total: production + labor,
  };
}

// ---------------------------------------------------------------------------
// Precificação
// ---------------------------------------------------------------------------

export interface ChannelFees {
  commissionPct: number; // 0..100
  commissionCap: number; // R$ por item, 0 = sem teto
  fixedFee: number; // R$ por item
  taxPct: number; // 0..100
}

export function shopeeFees(s: Settings): ChannelFees {
  return {
    commissionPct: s.shopee_commission_pct,
    commissionCap: s.shopee_commission_cap,
    fixedFee: s.shopee_fixed_fee,
    taxPct: s.tax_pct,
  };
}

export function directFees(s: Settings): ChannelFees {
  return { commissionPct: 0, commissionCap: 0, fixedFee: 0, taxPct: s.tax_pct };
}

export const PRODUCT_CHANNELS: Record<ProductChannel, string> = { shopee: "Shopee", direta: "Venda direta", ambos: "Shopee e direta" };

/** Canais em que o produto é vendido, na ordem em que aparecem na precificação. */
export function productChannels(ch: ProductChannel | undefined): ("shopee" | "direta")[] {
  if (ch === "direta") return ["direta"];
  if (ch === "ambos") return ["shopee", "direta"];
  return ["shopee"];
}

/** Taxas usadas para avaliar o preço do produto. Nos dois canais vale a Shopee, que cobra mais. */
export function productFees(ch: ProductChannel | undefined, s: Settings): ChannelFees {
  return ch === "direta" ? directFees(s) : shopeeFees(s);
}

/** Quanto sai de taxas e impostos para um item vendido a `price`. */
export function feesFor(price: number, f: ChannelFees) {
  let commission = price * (f.commissionPct / 100);
  if (f.commissionCap > 0) commission = Math.min(commission, f.commissionCap);
  const tax = price * (f.taxPct / 100);
  return { commission, fixed: f.fixedFee, tax, total: commission + f.fixedFee + tax };
}

/**
 * Menor preço que cobre `cost` e ainda deixa `marginPct` do preço como lucro.
 * marginPct = 0 devolve o preço de empate (preço mínimo).
 * Retorna NaN quando as porcentagens somam 100% ou mais (não existe preço possível).
 */
export function priceFor(cost: number, f: ChannelFees, marginPct = 0): number {
  const m = marginPct / 100;
  const t = f.taxPct / 100;
  const c = f.commissionPct / 100;
  const denom = 1 - c - t - m;
  if (denom <= 0) return NaN;
  const price = (cost + f.fixedFee) / denom;
  if (f.commissionCap > 0 && price * c > f.commissionCap) {
    // Acima do teto a comissão vira valor fixo.
    const d2 = 1 - t - m;
    if (d2 <= 0) return NaN;
    return (cost + f.fixedFee + f.commissionCap) / d2;
  }
  return price;
}

export interface PriceAnalysis {
  minPrice: number;
  suggestedPrice: number;
  /** Resultado com o preço praticado hoje. */
  current: { price: number; fees: number; profit: number; marginPct: number } | null;
}

export function analyzePrice(cost: number, f: ChannelFees, targetMarginPct: number, price: number): PriceAnalysis {
  const current =
    price > 0
      ? (() => {
          const fees = feesFor(price, f).total;
          const profit = price - fees - cost;
          return { price, fees, profit, marginPct: (profit / price) * 100 };
        })()
      : null;
  return {
    minPrice: priceFor(cost, f, 0),
    suggestedPrice: priceFor(cost, f, targetMarginPct),
    current,
  };
}

// ---------------------------------------------------------------------------
// Estoque
// ---------------------------------------------------------------------------

export interface StockRow {
  product: Product;
  produced: number;
  adjusted: number;
  sold: number;
  quantity: number;
  avgCost: number;
  value: number;
}

/** Custo médio ponderado das produções registradas até `upToDate` (inclusive). */
export function averageCost(productId: string, movements: Movement[], upToDate?: string): number | null {
  let qty = 0;
  let total = 0;
  for (const m of movements) {
    if (m.product_id !== productId || m.kind !== "producao" || m.quantity <= 0) continue;
    if (upToDate && m.date > upToDate) continue;
    qty += m.quantity;
    total += m.quantity * m.unit_cost;
  }
  return qty > 0 ? total / qty : null;
}

export function stock(db: Pick<Db, "products" | "movements" | "sales" | "settings" | "printers" | "materials" | "packagings">): StockRow[] {
  return db.products.map((product) => {
    let produced = 0;
    let adjusted = 0;
    for (const m of db.movements) {
      if (m.product_id !== product.id) continue;
      if (m.kind === "producao") produced += m.quantity;
      else adjusted += m.quantity;
    }
    let sold = 0;
    for (const s of db.sales) {
      if (s.product_id === product.id && s.status !== "cancelada") sold += s.quantity;
    }
    const quantity = produced + adjusted - sold;
    const avgCost = averageCost(product.id, db.movements) ?? productCost(product, db).production;
    return { product, produced, adjusted, sold, quantity, avgCost, value: Math.max(0, quantity) * avgCost };
  });
}

// ---------------------------------------------------------------------------
// Lançamentos e DRE
// ---------------------------------------------------------------------------

/**
 * Onde cada categoria aparece.
 * - dre: entra no resultado do mês (despesa ou receita operacional)
 * - caixa: só mexe no caixa (o custo já está no CMV, é investimento, ou é dinheiro dos sócios)
 */
export interface Category {
  key: string;
  label: string;
  kind: "despesa" | "receita";
  dre: boolean;
  hint: string;
}

export const CATEGORIES: Category[] = [
  { key: "marketing", label: "Marketing e anúncios", kind: "despesa", dre: true, hint: "Shopee Ads, impulsionamento, brindes de divulgação" },
  { key: "manutencao", label: "Manutenção extra", kind: "despesa", dre: true, hint: "Conserto fora do previsto no custo/hora" },
  { key: "software", label: "Software e assinaturas", kind: "despesa", dre: true, hint: "Modelos pagos, Patreon de designers, apps" },
  { key: "fixas", label: "Despesas fixas", kind: "despesa", dre: true, hint: "Internet, aluguel de espaço, parte da conta de luz fora das impressões" },
  { key: "frete", label: "Fretes e correios", kind: "despesa", dre: true, hint: "Envios fora da Shopee, coletas" },
  { key: "bancarias", label: "Taxas bancárias", kind: "despesa", dre: true, hint: "Tarifas, maquininha" },
  { key: "outras_despesas", label: "Outras despesas", kind: "despesa", dre: true, hint: "" },
  { key: "insumos", label: "Compra de filamento e insumos", kind: "despesa", dre: false, hint: "Só caixa: o custo entra no DRE pelo CMV quando a peça é vendida" },
  { key: "equipamento", label: "Compra de equipamento", kind: "despesa", dre: false, hint: "Fora das despesas: o desgaste já entra no custo das peças. As parcelas aparecem no DRE abaixo do resultado" },
  { key: "impostos_pagos", label: "Pagamento de impostos", kind: "despesa", dre: false, hint: "Só caixa: o imposto já é estimado sobre as vendas no DRE" },
  { key: "retirada", label: "Retirada dos sócios", kind: "despesa", dre: false, hint: "Dinheiro que vocês tiram da empresa" },
  { key: "outras_receitas", label: "Outras receitas", kind: "receita", dre: true, hint: "Serviço de impressão sob encomenda fora do estoque, etc." },
  { key: "aporte", label: "Aporte dos sócios", kind: "receita", dre: false, hint: "Dinheiro que vocês colocam na empresa" },
];

export const categoryOf = (key: string) => CATEGORIES.find((c) => c.key === key);

export const saleNet = (s: Sale) => s.gross - s.fees - s.shipping;

export interface Dre {
  month: string; // YYYY-MM
  orders: number;
  units: number;
  grossRevenue: number;
  marketplaceFees: number;
  shipping: number;
  taxes: number;
  netRevenue: number;
  cogs: number;
  grossProfit: number;
  expenses: { key: string; label: string; amount: number }[];
  totalExpenses: number;
  otherRevenue: number;
  netResult: number;
  /** Parcelas de equipamento que vencem no mês (caixa, fora do resultado). */
  equipmentPayments: number;
  afterEquipment: number;
  withdrawals: number;
  /** Sobra do mês = resultado − parcelas de equipamento − retiradas. */
  leftover: number;
  cashIn: number;
  cashOut: number;
}

export function dre(month: string, db: Pick<Db, "sales" | "entries" | "settings">): Dre {
  const inMonth = (d: string) => d.startsWith(month);
  const sales = db.sales.filter((s) => s.status !== "cancelada" && inMonth(s.date));
  // DRE pela data da compra (competência); caixa pela data de cada parcela.
  const entries = db.entries.filter((e) => inMonth(e.competence_date ?? e.date));
  const cashEntries = db.entries.filter((e) => inMonth(e.date));

  const grossRevenue = sum(sales, (s) => s.gross);
  const marketplaceFees = sum(sales, (s) => s.fees);
  const shipping = sum(sales, (s) => s.shipping);
  const taxes = grossRevenue * ((db.settings.tax_pct || 0) / 100);
  const netRevenue = grossRevenue - marketplaceFees - shipping - taxes;
  const cogs = sum(sales, (s) => s.quantity * s.unit_cost);
  const grossProfit = netRevenue - cogs;

  const expenses = CATEGORIES.filter((c) => c.kind === "despesa" && c.dre).map((c) => ({
    key: c.key,
    label: c.label,
    amount: sum(entries.filter((e) => e.category === c.key), (e) => e.amount),
  }));
  const totalExpenses = sum(expenses, (e) => e.amount);
  const otherRevenue = sum(entries.filter((e) => e.category === "outras_receitas"), (e) => e.amount);
  const netResult = grossProfit - totalExpenses + otherRevenue;

  const equipmentPayments = sum(cashEntries.filter((e) => e.category === "equipamento"), (e) => e.amount);
  const withdrawals = sum(cashEntries.filter((e) => e.category === "retirada"), (e) => e.amount);
  const cashIn = sum(sales, saleNet) + sum(cashEntries.filter((e) => e.kind === "receita"), (e) => e.amount);
  const cashOut = sum(cashEntries.filter((e) => e.kind === "despesa"), (e) => e.amount);

  return {
    month,
    orders: new Set(sales.map((s) => s.order_id || s.id)).size,
    units: sum(sales, (s) => s.quantity),
    grossRevenue: round2(grossRevenue),
    marketplaceFees: round2(marketplaceFees),
    shipping: round2(shipping),
    taxes: round2(taxes),
    netRevenue: round2(netRevenue),
    cogs: round2(cogs),
    grossProfit: round2(grossProfit),
    expenses,
    totalExpenses: round2(totalExpenses),
    otherRevenue: round2(otherRevenue),
    netResult: round2(netResult),
    equipmentPayments: round2(equipmentPayments),
    afterEquipment: round2(netResult - equipmentPayments),
    withdrawals: round2(withdrawals),
    leftover: round2(netResult - equipmentPayments - withdrawals),
    cashIn: round2(cashIn),
    cashOut: round2(cashOut),
  };
}

function sum<T>(arr: T[], f: (x: T) => number) {
  let t = 0;
  for (const x of arr) t += f(x) || 0;
  return t;
}

export function monthsOfYear(year: number) {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

export type { Entry };

// ---------------------------------------------------------------------------
// Estoque de filamento
// ---------------------------------------------------------------------------

/** Gramas de filamento por impressão (mesa inteira), incluindo a reserva de falhas. */
export function gramsPerPrint(p: Product, s: Settings) {
  return (p.grams || 0) * (1 + failureRate(p, s) / 100);
}

/** Filamento consumido por um registro de produção (registros antigos: calcula pela ficha). */
export function movementGrams(m: Movement, db: Pick<Db, "products" | "settings">): { materialId: string | null; grams: number } {
  if (m.kind !== "producao") return { materialId: null, grams: 0 };
  if (m.grams != null) return { materialId: m.material_id, grams: m.grams };
  const p = db.products.find((x) => x.id === m.product_id);
  if (!p) return { materialId: null, grams: 0 };
  const prints = m.quantity / Math.max(1, p.units_per_print || 1);
  return { materialId: p.material_id, grams: prints * gramsPerPrint(p, db.settings) };
}

export const LOW_FILAMENT_G = 250;

export interface FilamentRow {
  material: Material;
  bought: number;
  adjusted: number;
  used: number;
  grams: number;
  value: number;
  low: boolean;
}

export function filamentStock(db: Pick<Db, "materials" | "material_moves" | "movements" | "products" | "settings">): FilamentRow[] {
  return db.materials.map((material) => {
    let bought = 0;
    let adjusted = 0;
    for (const mv of db.material_moves) {
      if (mv.material_id !== material.id) continue;
      if (mv.kind === "compra") bought += mv.grams;
      else adjusted += mv.grams;
    }
    let used = 0;
    for (const m of db.movements) {
      const g = movementGrams(m, db);
      if (g.materialId === material.id) used += g.grams;
    }
    const grams = bought + adjusted - used;
    return {
      material,
      bought,
      adjusted,
      used,
      grams,
      value: (Math.max(0, grams) / 1000) * material.price_per_kg,
      low: (bought > 0 || adjusted > 0) && grams < LOW_FILAMENT_G,
    };
  });
}

// ---------------------------------------------------------------------------
// Fila de impressão
// ---------------------------------------------------------------------------

export const isOpen = (q: QueueItem) => q.status === "pendente" || q.status === "imprimindo";

export interface QueueLine {
  item: QueueItem;
  product: Product | undefined;
  prints: number; // mesas necessárias
  hours: number;
  grams: number;
}

export function queueLine(item: QueueItem, db: Pick<Db, "products" | "settings">): QueueLine {
  const product = db.products.find((p) => p.id === item.product_id);
  const per = Math.max(1, product?.units_per_print || 1);
  const prints = Math.ceil(item.quantity / per);
  return {
    item,
    product,
    prints,
    hours: prints * (product?.print_hours || 0),
    grams: product ? prints * gramsPerPrint(product, db.settings) : 0,
  };
}

/** Filamento que a fila aberta vai consumir, comparado com o que há em estoque. */
export function queueFilamentNeeds(db: Pick<Db, "queue" | "products" | "settings" | "materials" | "material_moves" | "movements">) {
  const need = new Map<string, number>();
  for (const q of db.queue.filter(isOpen)) {
    const l = queueLine(q, db);
    const mid = l.product?.material_id;
    if (mid) need.set(mid, (need.get(mid) ?? 0) + l.grams);
  }
  const stockRows = filamentStock(db);
  return [...need].map(([materialId, grams]) => {
    const row = stockRows.find((r) => r.material.id === materialId);
    const tracked = !!row && (row.bought > 0 || row.adjusted !== 0);
    return { material: row?.material, grams, available: row?.grams ?? 0, tracked, short: tracked && (row?.grams ?? 0) < grams };
  });
}

export interface Suggestion {
  product: Product;
  stock: number;
  queued: number;
  min: number;
  quantity: number; // sugerido, arredondado para mesas cheias
}

/** Produtos abaixo do estoque mínimo (ou negativos por venda sem estoque), descontando o que já está na fila. */
export function suggestions(db: Pick<Db, "products" | "movements" | "sales" | "queue" | "settings" | "printers" | "materials" | "packagings">): Suggestion[] {
  const out: Suggestion[] = [];
  for (const row of stock(db)) {
    const p = row.product;
    if (!p.active) continue;
    const queued = db.queue.filter((q) => isOpen(q) && q.product_id === p.id).reduce((t, q) => t + q.quantity, 0);
    const min = Math.max(0, p.min_stock || 0);
    const missing = min - row.quantity - queued;
    if (missing <= 0) continue;
    const per = Math.max(1, p.units_per_print || 1);
    out.push({ product: p, stock: row.quantity, queued, min, quantity: Math.ceil(missing / per) * per });
  }
  return out;
}
