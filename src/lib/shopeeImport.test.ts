import { describe, expect, it } from "vitest";
import { autoMap, buildRows, findHeaderRow, parseCsv } from "./shopeeImport";
import { defaultDb } from "./seed";
import { parseDate, parseNumber } from "./format";

const header = [
  "ID do pedido", "Status do pedido", "Data de criação do pedido", "Nº de referência do SKU principal",
  "Nome do Produto", "Nome da variação", "Preço original", "Preço acordado", "Quantidade",
  "Taxa de comissão", "Taxa de serviço", "Taxa de transação",
];

describe("importação Shopee", () => {
  it("detecta colunas pelo nome", () => {
    const m = autoMap(header);
    expect(m.order_id).toBe(0);
    expect(m.date).toBe(2);
    expect(m.sku).toBe(3);
    expect(m.unit_price).toBe(7);
    expect(m.quantity).toBe(8);
    expect(m.fee_service).toBe(10);
  });

  it("conta taxas do pedido uma vez e divide entre os itens", () => {
    const d = defaultDb();
    const rows = [
      ["Relatório de pedidos"],
      header,
      ["P1", "Concluído", "2026-12-01 10:00", "CHAV-01", "Chaveiro", "Azul", "20,00", "15,00", "2", "6,00", "1,80", "0,00"],
      ["P1", "Concluído", "2026-12-01 10:00", "", "Outro item", "", "", "10,00", "1", "6,00", "1,80", "0,00"],
      ["P2", "Cancelado", "02/12/2026", "CHAV-01", "Chaveiro", "", "", "15,00", "1", "", "", ""],
    ];
    const h = findHeaderRow(rows);
    expect(h).toBe(1);
    const out = buildRows(rows, h, autoMap(rows[h]), d.products, d.settings);
    expect(out).toHaveLength(3);
    const [a, b, c] = out;
    expect(a.gross).toBe(30);
    expect(a.fees + b.fees).toBeCloseTo(7.8);
    expect(a.fees).toBeCloseTo(7.8 * 0.75);
    expect(a.product_id).toBe(d.products[0].id);
    expect(b.product_id).toBeNull();
    expect(c.cancelled).toBe(true);
    expect(c.date).toBe("2026-12-02");
  });

  it("estima taxas quando a planilha não traz", () => {
    const d = defaultDb();
    const rows = [["ID do pedido", "Data", "Nome do Produto", "Quantidade", "Preço acordado"], ["X", "2026-12-01", "Chaveiro", 2, 10]];
    const out = buildRows(rows, 0, autoMap(rows[0]), d.products, d.settings);
    expect(out[0].feesEstimated).toBe(true);
    expect(out[0].fees).toBeCloseTo(2 * (10 * 0.2 + 4));
  });

  it("lê CSV com ponto e vírgula e aspas", () => {
    expect(parseCsv('a;b\n"x;1";2\n')).toEqual([["a", "b"], ["x;1", "2"]]);
  });

  it("lê números e datas brasileiros", () => {
    expect(parseNumber("R$ 1.234,56")).toBe(1234.56);
    expect(parseNumber("12.5")).toBe(12.5);
    expect(parseNumber("1.000")).toBe(1000);
    expect(parseNumber("-3,00")).toBe(-3);
    expect(parseDate("30/11/2026 14:00")).toBe("2026-11-30");
  });
});
