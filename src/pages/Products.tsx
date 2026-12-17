import { useMemo, useState } from "react";
import { useData } from "../lib/data";
import { analyzePrice, directFees, failureRate, PRODUCT_CHANNELS, productChannels, productCost, productFees, shopeeFees, type CostBreakdown } from "../lib/calc";
import { money, percent, uid } from "../lib/format";
import type { Product, ProductChannel } from "../lib/types";
import { Badge, Empty, Field, Modal, NumberInput, PageHeader, Table } from "../components/ui";
import { confirmDelete, notify } from "../components/dialog";


const blank = (): Product => ({
  id: uid(),
  name: "",
  sku: "",
  printer_id: null,
  material_id: null,
  grams: 0,
  print_hours: 0,
  units_per_print: 1,
  labor_minutes: 5,
  packaging_id: null,
  other_costs: 0,
  sale_price: 0,
  active: true,
  notes: "",
  min_stock: 0,
  channel: "shopee",
  failure_rate_pct: null,
});

export default function Products() {
  const { db, remove } = useData();
  const [editing, setEditing] = useState<Product | null>(null);
  const [q, setQ] = useState("");
  const s = db.settings;

  const rows = useMemo(
    () =>
      db.products
        .filter((p) => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
        .map((p) => {
          const c = productCost(p, db);
          return { p, c, a: analyzePrice(c.total, productFees(p.channel, s), s.target_margin_pct, p.sale_price) };
        }),
    [db, q, s],
  );

  const newProduct = () => {
    const p = blank();
    p.printer_id = db.printers.find((x) => x.active)?.id ?? null;
    p.material_id = db.materials.find((x) => x.active)?.id ?? null;
    p.packaging_id = db.packagings.find((x) => x.active)?.id ?? null;
    setEditing(p);
  };

  return (
    <>
      <PageHeader
        title="Produtos"
        subtitle="Ficha de custo e preço mínimo de cada peça"
        actions={<button className="btn-primary" onClick={newProduct}>+ Novo produto</button>}
      />

      {db.products.length > 3 && (
        <input className="input mb-4 max-w-xs" placeholder="Buscar por nome ou SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
      )}

      {rows.length === 0 ? (
        <Empty>Nenhum produto ainda. Cadastre o primeiro para ver o custo e o preço mínimo.</Empty>
      ) : (
        <Table
          head={
            <tr>
              <th className="th">Produto</th>
              <th className="th num">Custo produção</th>
              <th className="th num">Custo + mão de obra</th>
              <th className="th num">Preço mínimo</th>
              <th className="th num">Sugerido</th>
              <th className="th num">Preço atual</th>
              <th className="th num">Margem</th>
              <th className="th"></th>
            </tr>
          }
        >
          {rows.map(({ p, c, a }) => (
            <tr key={p.id} className={`cursor-pointer hover:bg-slate-50 ${p.active ? "" : "opacity-50"}`} onClick={() => setEditing({ ...p })}>
              <td className="td">
                <p className="font-medium text-slate-900">{p.name}</p>
                <p className="text-xs text-slate-400">{PRODUCT_CHANNELS[p.channel ?? "shopee"]} · {p.sku || "sem SKU"}{!p.active && " · inativo"}</p>
              </td>
              <td className="td num">{money(c.production)}</td>
              <td className="td num">{money(c.total)}</td>
              <td className="td num font-medium">{money(a.minPrice)}</td>
              <td className="td num text-brand-700">{money(a.suggestedPrice)}</td>
              <td className="td num">{p.sale_price ? money(p.sale_price) : "—"}</td>
              <td className="td num">{a.current ? <MarginBadge pct={a.current.marginPct} target={s.target_margin_pct} /> : "—"}</td>
              <td className="td text-right">
                <button
                  className="btn-danger px-2 py-1 text-xs"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (db.movements.some((m) => m.product_id === p.id) || db.sales.some((x) => x.product_id === p.id)) {
                      notify("Este produto já tem produção ou vendas. Marque como inativo em vez de apagar.");
                      return;
                    }
                    if (await confirmDelete(p.name)) void remove("products", p.id);
                  }}
                >
                  Apagar
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}

      <p className="mt-3 text-xs text-slate-400">
        Preço mínimo: preço em que você empata no canal do produto. Na Shopee, depois da comissão ({percent(s.shopee_commission_pct)} + {money(s.shopee_fixed_fee)} por item)
        {s.tax_pct > 0 && ` e do imposto (${percent(s.tax_pct)})`}. Sugerido: com margem de {percent(s.target_margin_pct)} sobre o preço.
      </p>

      {editing && <ProductEditor product={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function MarginBadge({ pct, target }: { pct: number; target: number }) {
  const tone = pct < 0 ? "red" : pct < target ? "amber" : "green";
  return <Badge tone={tone}>{percent(pct)}</Badge>;
}

function ProductEditor({ product, onClose }: { product: Product; onClose: () => void }) {
  const { db, save } = useData();
  const [p, setP] = useState(product);
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setP((x) => ({ ...x, [k]: v }));
  const c = productCost(p, db);
  const isNew = !db.products.some((x) => x.id === p.id);

  async function submit() {
    if (!p.name.trim()) return notify("Dê um nome ao produto.");
    await save("products", { ...p, name: p.name.trim(), sku: p.sku.trim() });
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={isNew ? "Novo produto" : p.name} wide>
      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <Field label="Nome do produto"><input className="input" value={p.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field>
            <Field label="SKU" hint="Use o mesmo da Shopee"><input className="input" value={p.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
          </div>

          <Section title="Impressão" hint="Valores do fatiador para a mesa inteira">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Impressora">
                <select className="input" value={p.printer_id ?? ""} onChange={(e) => set("printer_id", e.target.value || null)}>
                  <option value="">—</option>
                  {db.printers.filter((x) => x.active || x.id === p.printer_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </Field>
              <Field label="Filamento">
                <select className="input" value={p.material_id ?? ""} onChange={(e) => set("material_id", e.target.value || null)}>
                  <option value="">—</option>
                  {db.materials.filter((x) => x.active || x.id === p.material_id).map((x) => (
                    <option key={x.id} value={x.id}>{x.name} {x.color && `(${x.color})`} · {money(x.price_per_kg)}/kg</option>
                  ))}
                </select>
              </Field>
              <Field label="Filamento usado" hint="Inclua suportes e purga"><NumberInput value={p.grams} onChange={(v) => set("grams", v)} suffix="g" min={0} /></Field>
              <Field label="Tempo de impressão" hint={hoursHint(p.print_hours)}><NumberInput value={p.print_hours} onChange={(v) => set("print_hours", v)} suffix="h" min={0} step="0.05" /></Field>
              <Field label="Peças por impressão" hint="Quantas saem na mesma mesa"><NumberInput value={p.units_per_print} onChange={(v) => set("units_per_print", Math.max(1, Math.round(v)))} suffix="un" min={1} step="1" /></Field>
            </div>
          </Section>

          <Section title="Por peça">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Embalagem">
                <select className="input" value={p.packaging_id ?? ""} onChange={(e) => set("packaging_id", e.target.value || null)}>
                  <option value="">Sem embalagem</option>
                  {db.packagings.filter((x) => x.active || x.id === p.packaging_id).map((x) => <option key={x.id} value={x.id}>{x.name} · {money(x.unit_cost)}</option>)}
                </select>
              </Field>
              <Field label="Outros materiais" hint="Ímãs, argolas, parafusos, tinta…"><NumberInput value={p.other_costs} onChange={(v) => set("other_costs", v)} prefix="R$" min={0} /></Field>
              <Field label="Seu tempo por peça" hint="Tirar da mesa, acabamento, embalar"><NumberInput value={p.labor_minutes} onChange={(v) => set("labor_minutes", v)} suffix="min" min={0} /></Field>
              <Field label="Preço de venda atual" hint="Deixe 0 se ainda não definiu"><NumberInput value={p.sale_price} onChange={(v) => set("sale_price", v)} prefix="R$" min={0} /></Field>
            </div>
            <div className="mt-3">
              <p className="mb-1.5 text-sm font-medium text-slate-700">Onde vende</p>
              <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                {(Object.keys(PRODUCT_CHANNELS) as ProductChannel[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => set("channel", k)}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${(p.channel ?? "shopee") === k ? "bg-brand-500 text-slate-950" : "text-slate-600 hover:text-slate-900"}`}
                  >
                    {PRODUCT_CHANNELS[k]}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {p.channel === "direta" ? "Sem comissão da Shopee: o preço é calculado só com custo, imposto e margem." : p.channel === "ambos" ? "Mostra os dois cálculos. Os alertas usam a Shopee, que cobra mais." : "O preço considera a comissão e a taxa fixa da Shopee."}
              </p>
            </div>
          </Section>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Estoque mínimo" hint="Quando o estoque ficar abaixo disso, a peça aparece como sugestão na Fila de impressão. 0 = só sob demanda">
              <NumberInput value={p.min_stock} onChange={(v) => set("min_stock", Math.max(0, Math.round(v)))} suffix="un" min={0} step="1" />
            </Field>
            <Field
              label="Reserva para falhas"
              hint={
                p.failure_rate_pct == null ? (
                  `Usando o padrão das Configurações (${percent(db.settings.failure_rate_pct)}). Aumente para peça nova ou de design próprio, que ainda pode dar erro.`
                ) : (
                  <>
                    Só deste produto. Padrão: {percent(db.settings.failure_rate_pct)}.{" "}
                    <button type="button" className="text-brand-600 hover:underline" onClick={() => set("failure_rate_pct", null)}>Voltar ao padrão</button>
                  </>
                )
              }
            >
              <NumberInput value={failureRate(p, db.settings)} onChange={(v) => set("failure_rate_pct", Math.max(0, v))} suffix="%" min={0} />
            </Field>
          </div>

          <Field label="Observações"><textarea className="input min-h-[60px]" value={p.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={p.active} onChange={(e) => set("active", e.target.checked)} /> Produto ativo
          </label>
        </div>

        <div className="space-y-4">
          <CostCard c={c} />
          <PricingCard cost={c.total} price={p.sale_price} channel={p.channel} onUse={(v) => set("sale_price", roundUpTo90(v))} />
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <button className="btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn-primary" onClick={submit}>Salvar</button>
      </div>
    </Modal>
  );
}

/** Arredonda para cima terminando em ,90 (17,34 → 17,90; 17,95 → 18,90). */
function roundUpTo90(v: number) {
  let r = Math.floor(v) + 0.9;
  if (r < v) r += 1;
  return Math.round(r * 100) / 100;
}

function hoursHint(h: number) {
  if (!h) return "Ex.: 1,5 = 1h30";
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${hh}h${String(mm).padStart(2, "0")}min`;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-700">
        {title} {hint && <span className="font-normal text-slate-400">· {hint}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

function CostCard({ c }: { c: CostBreakdown }) {
  const lines: [string, number][] = [
    ["Filamento", c.filament],
    ["Energia", c.energy],
    ["Desgaste da impressora", c.machine],
    ["Manutenção", c.maintenance],
    [`Reserva para falhas (${percent(c.failureRatePct)})`, c.failures],
    ["Embalagem", c.packaging],
    ["Outros materiais", c.other],
  ];
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <p className="mb-2 text-sm font-semibold text-slate-700">Custo por peça</p>
      <dl className="space-y-1 text-sm">
        {lines.map(([l, v]) => (
          <div key={l} className="flex justify-between text-slate-600"><dt>{l}</dt><dd className="tabular-nums">{money(v)}</dd></div>
        ))}
        <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-800"><dt>Custo de produção</dt><dd className="tabular-nums">{money(c.production)}</dd></div>
        <div className="flex justify-between text-slate-600"><dt>Seu tempo</dt><dd className="tabular-nums">{money(c.labor)}</dd></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 font-bold text-slate-900"><dt>Custo total</dt><dd className="tabular-nums">{money(c.total)}</dd></div>
      </dl>
      <p className="mt-2 text-[11px] leading-snug text-slate-400">O custo de produção é o valor que entra no estoque. Seu tempo entra só no preço.</p>
    </div>
  );
}

function PricingCard({ cost, price, channel, onUse }: { cost: number; price: number; channel: ProductChannel; onUse: (v: number) => void }) {
  const { db } = useData();
  const s = db.settings;
  const channels = productChannels(channel).map((ch) =>
    ch === "shopee"
      ? { label: "Shopee", a: analyzePrice(cost, shopeeFees(s), s.target_margin_pct, price) }
      : { label: "Venda direta", a: analyzePrice(cost, directFees(s), s.target_margin_pct, price) },
  );
  return (
    <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
      <p className="mb-3 text-sm font-semibold text-slate-700">Precificação</p>
      <div className="space-y-3">
        {channels.map(({ label, a }) => (
          <div key={label}>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-white p-2">
                <p className="text-[11px] text-slate-500">Mínimo (empata)</p>
                <p className="font-bold tabular-nums text-slate-900">{money(a.minPrice)}</p>
              </div>
              <button type="button" className="rounded-lg bg-white p-2 text-left ring-brand-200 hover:ring-2" onClick={() => Number.isFinite(a.suggestedPrice) && onUse(a.suggestedPrice)} title="Usar como preço de venda">
                <p className="text-[11px] text-slate-500">Sugerido ({percent(s.target_margin_pct)})</p>
                <p className="font-bold tabular-nums text-brand-700">{money(a.suggestedPrice)}</p>
              </button>
            </div>
            {a.current && (
              <p className={`mt-1 text-xs ${a.current.profit < 0 ? "text-red-600" : "text-slate-600"}`}>
                A {money(price)}: taxas {money(a.current.fees)} · lucro <b>{money(a.current.profit)}</b> ({percent(a.current.marginPct)})
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-400">Clique no sugerido para usar como preço (arredonda para ,90).</p>
    </div>
  );
}
