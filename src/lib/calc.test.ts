import { describe, expect, it } from "vitest";
import { analyzePrice, dre, feesFor, priceFor, productCost, stock, shopeeFees } from "./calc";
import { defaultDb } from "./seed";
import { buildInstallments } from "./installments";
import type { Db } from "./types";

const db = (): Db => defaultDb();
const ent = { payment_method: "pix", installment: 1, installments: 1, group_id: null, competence_date: null, card_id: null };

describe("custo do produto", () => {
  it("rateia a impressão pela quantidade de peças da mesa", () => {
    const d = db();
    const c = productCost(d.products[0], d);
    // 40 g de PLA a R$100/kg = R$4 por mesa / 8 peças
    expect(c.filament).toBeCloseTo(0.5);
    // 120 W × 2 h × R$0,90 = R$0,216 / 8
    expect(c.energy).toBeCloseTo(0.027);
    // R$3000 / 5000 h × 2 h / 8
    expect(c.machine).toBeCloseTo(0.15);
    expect(c.maintenance).toBeCloseTo(0.075);
    expect(c.failures).toBeCloseTo((0.5 + 0.027 + 0.15 + 0.075) * 0.05);
    expect(c.labor).toBeCloseTo(1); // 3 min a R$20/h
    expect(c.total).toBeCloseTo(c.production + 1);
  });
});

describe("precificação", () => {
  it("preço mínimo empata depois das taxas da Shopee", () => {
    const d = db();
    const f = shopeeFees(d.settings);
    const cost = 10;
    const p = priceFor(cost, f);
    expect(p - feesFor(p, f).total - cost).toBeCloseTo(0);
  });

  it("preço sugerido entrega a margem pedida", () => {
    const f = shopeeFees(db().settings);
    const p = priceFor(10, f, 30);
    const profit = p - feesFor(p, f).total - 10;
    expect(profit / p).toBeCloseTo(0.3);
  });

  it("respeita o teto da comissão", () => {
    const f = { commissionPct: 20, commissionCap: 100, fixedFee: 4, taxPct: 0 };
    const p = priceFor(1000, f);
    expect(feesFor(p, f).commission).toBe(100);
    expect(p - feesFor(p, f).total - 1000).toBeCloseTo(0);
  });

  it("calcula lucro com o preço praticado", () => {
    const f = { commissionPct: 20, commissionCap: 0, fixedFee: 4, taxPct: 0 };
    const a = analyzePrice(5, f, 30, 20);
    expect(a.current!.fees).toBeCloseTo(8);
    expect(a.current!.profit).toBeCloseTo(7);
  });

  it("devolve NaN quando taxas + margem passam de 100%", () => {
    expect(priceFor(10, { commissionPct: 60, commissionCap: 0, fixedFee: 0, taxPct: 0 }, 50)).toBeNaN();
  });
});

describe("estoque e DRE", () => {
  it("estoque = produzido + ajustes − vendido, a custo médio", () => {
    const d = db();
    const pid = d.products[0].id;
    d.movements.push(
      { id: "m1", date: "2026-12-01", product_id: pid, kind: "producao", quantity: 10, unit_cost: 2, notes: "", material_id: null, grams: null },
      { id: "m2", date: "2026-12-02", product_id: pid, kind: "producao", quantity: 10, unit_cost: 4, notes: "", material_id: null, grams: null },
      { id: "m3", date: "2026-12-02", product_id: pid, kind: "ajuste", quantity: -1, unit_cost: 0, notes: "", material_id: null, grams: null },
    );
    d.sales.push(
      { id: "s1", date: "2026-12-03", channel: "shopee", order_id: "A", product_id: pid, description: "", quantity: 4, gross: 60, fees: 20, shipping: 0, unit_cost: 3, status: "concluida" },
      { id: "s2", date: "2026-12-03", channel: "shopee", order_id: "B", product_id: pid, description: "", quantity: 5, gross: 75, fees: 25, shipping: 0, unit_cost: 3, status: "cancelada" },
    );
    const row = stock(d)[0];
    expect(row.quantity).toBe(15);
    expect(row.avgCost).toBe(3);
    expect(row.value).toBe(45);
  });

  it("DRE separa o que é resultado do que é só caixa", () => {
    const d = db();
    d.settings.tax_pct = 6;
    d.sales.push({ id: "s1", date: "2026-12-03", channel: "shopee", order_id: "A", product_id: null, description: "", quantity: 2, gross: 100, fees: 28, shipping: 2, unit_cost: 10, status: "concluida" });
    d.entries.push(
      { id: "e1", date: "2026-12-05", kind: "despesa", category: "marketing", description: "Ads", amount: 15, ...ent },
      { id: "e2", date: "2026-12-05", kind: "despesa", category: "insumos", description: "Filamento", amount: 200, ...ent },
      { id: "e3", date: "2026-12-06", kind: "despesa", category: "retirada", description: "", amount: 50, ...ent },
      { id: "e4", date: "2026-11-06", kind: "despesa", category: "marketing", description: "mês anterior", amount: 999, ...ent },
    );
    const r = dre("2026-12", d);
    expect(r.grossRevenue).toBe(100);
    expect(r.taxes).toBe(6);
    expect(r.netRevenue).toBe(64);
    expect(r.cogs).toBe(20);
    expect(r.grossProfit).toBe(44);
    expect(r.totalExpenses).toBe(15);
    expect(r.netResult).toBe(29);
    expect(r.withdrawals).toBe(50);
    expect(r.cashIn).toBe(70);
    expect(r.cashOut).toBe(265);
  });

  it("parcelado: DRE no mês da compra, caixa em cada vencimento", () => {
    const d = db();
    d.entries.push(
      ...buildInstallments({ kind: "despesa", category: "marketing", description: "Ads", payment_method: "credito", total: 300, installments: 3, purchaseDate: "2026-12-10", firstDue: "2027-01-10", card_id: null }),
    );
    expect(dre("2026-12", d).totalExpenses).toBe(300);
    expect(dre("2026-12", d).cashOut).toBe(0);
    expect(dre("2027-01", d).totalExpenses).toBe(0);
    expect(dre("2027-01", d).cashOut).toBe(100);
    expect(dre("2027-03", d).cashOut).toBe(100);
  });

  it("parcela de equipamento aparece todo mês abaixo do resultado", () => {
    const d = db();
    d.entries.push(
      ...buildInstallments({ kind: "despesa", category: "equipamento", description: "Impressora", payment_method: "pix", total: 3000, installments: 10, purchaseDate: "2026-12-07", firstDue: "2026-12-07", card_id: null }),
    );
    for (const m of ["2026-12", "2027-05", "2027-09"]) {
      const r = dre(m, d);
      expect(r.netResult).toBe(0);
      expect(r.equipmentPayments).toBe(300);
      expect(r.afterEquipment).toBe(-300);
    }
    expect(dre("2027-10", d).equipmentPayments).toBe(0);
  });
});

describe("estoque de filamento", () => {
  it("compra entra, impressão consome (com reserva de falhas), ajuste corrige", async () => {
    const { filamentStock } = await import("./calc");
    const d = defaultDb();
    const mat = d.materials[0].id;
    const p = d.products[0]; // 40 g por mesa de 8 peças, falhas 5%
    d.material_moves.push(
      { id: "c1", date: "2026-12-01", material_id: mat, kind: "compra", grams: 1000, price_per_kg: 100, entry_group_id: null, notes: "" },
      { id: "a1", date: "2026-12-03", material_id: mat, kind: "ajuste", grams: -20, price_per_kg: 0, entry_group_id: null, notes: "" },
    );
    d.movements.push(
      { id: "m1", date: "2026-12-02", product_id: p.id, kind: "producao", quantity: 16, unit_cost: 1, notes: "", material_id: mat, grams: 84 },
      { id: "m2", date: "2026-12-02", product_id: p.id, kind: "producao", quantity: 8, unit_cost: 1, notes: "", material_id: null, grams: null }, // antigo
    );
    const r = filamentStock(d)[0];
    expect(r.used).toBeCloseTo(84 + 42);
    expect(r.grams).toBeCloseTo(1000 - 20 - 126);
    expect(r.value).toBeCloseTo(0.854 * 100);
    expect(r.low).toBe(false);
  });
});

describe("fila de impressão", () => {
  const item = (over: Partial<import("./types").QueueItem>) => ({
    id: "q", created_at: "2026-12-07", product_id: "", quantity: 1, due_date: null, order_ref: "", notes: "",
    status: "pendente" as const, position: 0, movement_id: null, done_at: null, ...over,
  });

  it("calcula mesas, horas e gramas", async () => {
    const { queueLine } = await import("./calc");
    const d = defaultDb();
    const p = d.products[0]; // 8 por mesa, 2 h, 40 g
    const l = queueLine(item({ product_id: p.id, quantity: 10 }), d);
    expect(l.prints).toBe(2);
    expect(l.hours).toBe(4);
    expect(l.grams).toBeCloseTo(84);
  });

  it("sugere o que falta para o estoque mínimo, descontando a fila e arredondando para mesa cheia", async () => {
    const { suggestions } = await import("./calc");
    const d = defaultDb();
    const p = d.products[0];
    p.min_stock = 10;
    d.movements.push({ id: "m", date: "2026-12-01", product_id: p.id, kind: "producao", quantity: 3, unit_cost: 1, notes: "", material_id: null, grams: null });
    d.queue.push(item({ product_id: p.id, quantity: 2 }));
    const [s] = suggestions(d);
    expect(s.stock).toBe(3);
    expect(s.queued).toBe(2);
    expect(s.quantity).toBe(8); // faltam 5 → 1 mesa de 8
    d.queue.push(item({ id: "q2", product_id: p.id, quantity: 8 }));
    expect(suggestions(d)).toHaveLength(0);
  });

  it("venda sem estoque gera sugestão mesmo sem mínimo", async () => {
    const { suggestions } = await import("./calc");
    const d = defaultDb();
    const p = d.products[0];
    d.sales.push({ id: "s", date: "2026-12-07", channel: "shopee", order_id: "X", product_id: p.id, description: "", quantity: 2, gross: 30, fees: 10, shipping: 0, unit_cost: 3, status: "concluida" });
    expect(suggestions(d)[0].quantity).toBe(8);
  });
});
