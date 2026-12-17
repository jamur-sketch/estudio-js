import type { Db, Settings } from "./types";

// Valores iniciais. Todos podem ser alterados em Configurações.
// As taxas da Shopee mudam com frequência: confira na Central do Vendedor.
export const DEFAULT_SETTINGS: Settings = {
  id: 1,
  kwh_price: 0.9,
  labor_per_hour: 20,
  failure_rate_pct: 5,
  shopee_commission_pct: 20,
  shopee_commission_cap: 100,
  shopee_fixed_fee: 4,
  tax_pct: 0,
  target_margin_pct: 30,
};

const PRINTER_ID = "00000000-0000-4000-8000-000000000001";
const MATERIAL_ID = "00000000-0000-4000-8000-000000000002";
const PACK_ID = "00000000-0000-4000-8000-000000000003";

export function defaultDb(empty = false): Db {
  if (empty) {
    return { settings: DEFAULT_SETTINGS, printers: [], materials: [], packagings: [], products: [], movements: [], sales: [], cards: [], entries: [], material_moves: [], queue: [] };
  }
  return {
    settings: DEFAULT_SETTINGS,
    printers: [
      { id: PRINTER_ID, name: "Minha impressora", power_w: 120, price: 3000, life_hours: 5000, maintenance_per_hour: 0.3, active: true },
    ],
    materials: [
      { id: MATERIAL_ID, name: "PLA básico", kind: "PLA", color: "Preto", price_per_kg: 100, active: true },
    ],
    packagings: [{ id: PACK_ID, name: "Saquinho + caixa P", unit_cost: 1.5, active: true }],
    products: [
      {
        id: "00000000-0000-4000-8000-000000000004",
        name: "Exemplo: chaveiro personalizado",
        sku: "CHAV-01",
        printer_id: PRINTER_ID,
        material_id: MATERIAL_ID,
        grams: 40,
        print_hours: 2,
        units_per_print: 8,
        labor_minutes: 3,
        packaging_id: PACK_ID,
        other_costs: 0.8,
        sale_price: 14.9,
        active: true,
        notes: "Produto de exemplo: edite ou apague.",
        min_stock: 0,
        channel: "shopee",
        failure_rate_pct: null,
      },
    ],
    movements: [],
    sales: [],
    cards: [],
    entries: [],
    material_moves: [],
    queue: [],
  };
}
