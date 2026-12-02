import { describe, expect, it } from "vitest";
import { addMonths, buildInstallments, purchaseOf } from "./installments";

describe("parcelamento", () => {
  it("soma meses respeitando fim de mês e virada de ano", () => {
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  });

  it("divide o total e joga os centavos na última parcela", () => {
    const rows = buildInstallments({ kind: "despesa", category: "insumos", description: "Filamento PETG", payment_method: "credito", total: 100, installments: 3, purchaseDate: "2026-12-02", firstDue: "2027-01-05" });
    expect(rows.map((r) => r.amount)).toEqual([33.33, 33.33, 33.34]);
    expect(rows.map((r) => r.date)).toEqual(["2027-01-05", "2027-02-05", "2027-03-05"]);
    expect(rows.every((r) => r.group_id === rows[0].group_id && r.competence_date === "2026-12-02")).toBe(true);
    expect(rows[2].installment).toBe(3);
  });

  it("à vista não cria grupo e reconstrói a compra", () => {
    const [one] = buildInstallments({ kind: "despesa", category: "insumos", description: "x", payment_method: "pix", total: 50, installments: 1, purchaseDate: "2026-12-02", firstDue: "2026-12-02" });
    expect(one.group_id).toBeNull();
    const rows = buildInstallments({ kind: "despesa", category: "insumos", description: "y", payment_method: "credito", total: 90, installments: 3, purchaseDate: "2026-12-02", firstDue: "2027-01-02" });
    const { purchase } = purchaseOf(rows[1], [one, ...rows]);
    expect(purchase.total).toBe(90);
    expect(purchase.installments).toBe(3);
    expect(purchase.firstDue).toBe("2027-01-02");
  });
});
