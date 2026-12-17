// Entidades do sistema. Nomes em snake_case para casar com as colunas do Supabase.

export interface Settings {
  id: number;
  kwh_price: number; // R$ por kWh
  labor_per_hour: number; // R$ por hora do seu trabalho (só entra na precificação)
  failure_rate_pct: number; // % de impressões perdidas (reimpressão)
  shopee_commission_pct: number; // % de comissão + programa de frete
  shopee_commission_cap: number; // teto da comissão por item (R$). 0 = sem teto
  shopee_fixed_fee: number; // taxa fixa por item vendido (R$)
  tax_pct: number; // % de imposto sobre a venda (0 enquanto for CPF)
  target_margin_pct: number; // margem de lucro desejada sobre o preço
}

export interface Printer {
  id: string;
  name: string;
  power_w: number; // consumo médio em watts
  price: number; // valor pago na impressora
  life_hours: number; // vida útil estimada em horas de impressão
  maintenance_per_hour: number; // bicos, PEI, correias... rateado por hora
  active: boolean;
}

export interface Material {
  id: string;
  name: string;
  kind: string; // PLA, PETG, ABS, TPU, Resina...
  color: string;
  price_per_kg: number;
  active: boolean;
}

export interface Packaging {
  id: string;
  name: string;
  unit_cost: number;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  printer_id: string | null;
  material_id: string | null;
  grams: number; // filamento por impressão (mesa inteira), incluindo suportes
  print_hours: number; // tempo da impressão (mesa inteira)
  units_per_print: number; // quantas peças saem por impressão
  labor_minutes: number; // seu tempo por peça (preparo, acabamento, embalar)
  packaging_id: string | null;
  other_costs: number; // por peça: ímãs, parafusos, tinta, etiqueta...
  sale_price: number; // preço praticado hoje
  active: boolean;
  notes: string;
  min_stock: number; // abaixo disso o sistema sugere imprimir
  channel: ProductChannel; // onde a peça é vendida: define as taxas do preço
  failure_rate_pct: number | null; // reserva de falhas só deste produto; null = padrão das Configurações
}

export type ProductChannel = "shopee" | "direta" | "ambos";

/** producao = peças boas que entraram no estoque; ajuste = correção manual (pode ser negativa). */
export type MovementKind = "producao" | "ajuste";

export interface Movement {
  id: string;
  date: string; // YYYY-MM-DD
  product_id: string;
  kind: MovementKind;
  quantity: number;
  unit_cost: number; // custo unitário de produção no momento do registro
  notes: string;
  material_id: string | null; // filamento consumido nesta impressão
  grams: number | null; // gramas consumidos (null = registros antigos, calcula pela ficha)
}

/** Entrada ou ajuste no estoque de filamento. O consumo vem das impressões. */
export interface MaterialMove {
  id: string;
  date: string;
  material_id: string;
  kind: "compra" | "ajuste";
  grams: number; // + entra, − sai
  price_per_kg: number; // preço pago (compras)
  entry_group_id: string | null; // despesa que gerou esta compra
  notes: string;
}

export type SaleChannel = "shopee" | "direta" | "outro";
export type SaleStatus = "concluida" | "cancelada";

export interface Sale {
  id: string;
  date: string; // YYYY-MM-DD
  channel: SaleChannel;
  order_id: string;
  product_id: string | null;
  description: string;
  quantity: number;
  gross: number; // valor bruto da venda (preço × qtd)
  fees: number; // taxas do marketplace
  shipping: number; // frete pago por você
  unit_cost: number; // custo médio do estoque no momento da venda (CMV)
  status: SaleStatus;
}

export type EntryKind = "despesa" | "receita";

export interface Entry {
  id: string;
  date: string;
  kind: EntryKind;
  category: string;
  description: string;
  amount: number; // sempre positivo (valor desta parcela)
  payment_method: string; // pix, credito, debito, dinheiro, boleto, transferencia
  installment: number; // nº desta parcela (1 quando à vista)
  installments: number; // total de parcelas
  group_id: string | null; // liga as parcelas da mesma compra
  competence_date: string | null; // data da compra (DRE); `date` é o vencimento (caixa)
  card_id: string | null; // cartão usado, quando for crédito
}

export interface Card {
  id: string;
  name: string; // ex.: "Nubank", "Inter da empresa"
  closing_day: number; // dia em que a fatura fecha
  due_day: number; // dia em que a fatura vence
  active: boolean;
}

export interface Db {
  settings: Settings;
  printers: Printer[];
  materials: Material[];
  packagings: Packaging[];
  products: Product[];
  movements: Movement[];
  sales: Sale[];
  cards: Card[];
  entries: Entry[];
  material_moves: MaterialMove[];
  queue: QueueItem[];
}

export type CollectionName = Exclude<keyof Db, "settings">;

export type QueueStatus = "pendente" | "imprimindo" | "concluida" | "cancelada";

/** Item da fila de impressão. */
export interface QueueItem {
  id: string;
  created_at: string; // YYYY-MM-DD
  product_id: string;
  quantity: number; // peças boas necessárias
  due_date: string | null; // prazo (ex.: data de envio do pedido)
  order_ref: string; // nº do pedido, cliente…
  notes: string;
  status: QueueStatus;
  position: number; // ordem na fila (menor = primeiro)
  movement_id: string | null; // impressão registrada ao concluir
  done_at: string | null;
}
