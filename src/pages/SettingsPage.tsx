import { useState, type ReactNode } from "react";
import { useData } from "../lib/data";
import { money, today, uid } from "../lib/format";
import { DEFAULT_SETTINGS } from "../lib/seed";
import type { Card as CreditCard, Db, Material, Packaging, Printer, Settings } from "../lib/types";
import { Field, NumberInput, PageHeader } from "../components/ui";
import { ask, confirmDelete, notify } from "../components/dialog";


export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Configurações" subtitle="Base de custos usada em toda a precificação" />
      <div className="space-y-6">
        <GeneralCard />
        <PrintersCard />
        <MaterialsCard />
        <PackagingsCard />
        <CardsCard />
        <BackupCard />
      </div>
    </>
  );
}

function Card({ title, hint, children, action }: { title: string; hint?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function GeneralCard() {
  const { db, saveSettings } = useData();
  const [s, setS] = useState<Settings>(db.settings);
  const dirty = JSON.stringify(s) !== JSON.stringify(db.settings);
  const set = (k: keyof Settings) => (v: number) => setS({ ...s, [k]: v });

  return (
    <Card
      title="Custos e taxas"
      action={dirty && <button className="btn-primary" onClick={() => saveSettings(s)}>Salvar</button>}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Energia (R$/kWh)" hint="Valor da conta ÷ kWh, com impostos"><NumberInput value={s.kwh_price} onChange={set("kwh_price")} prefix="R$" min={0} /></Field>
        <Field label="Sua hora de trabalho" hint="Entra no preço, não no estoque"><NumberInput value={s.labor_per_hour} onChange={set("labor_per_hour")} prefix="R$" min={0} /></Field>
        <Field label="Taxa de falhas" hint="% de impressões que dão errado"><NumberInput value={s.failure_rate_pct} onChange={set("failure_rate_pct")} suffix="%" min={0} /></Field>
        <Field label="Margem desejada" hint="Lucro sobre o preço de venda"><NumberInput value={s.target_margin_pct} onChange={set("target_margin_pct")} suffix="%" min={0} /></Field>
        <Field label="Comissão Shopee" hint="Comissão + programa de frete"><NumberInput value={s.shopee_commission_pct} onChange={set("shopee_commission_pct")} suffix="%" min={0} /></Field>
        <Field label="Teto da comissão" hint="Por item. 0 = sem teto"><NumberInput value={s.shopee_commission_cap} onChange={set("shopee_commission_cap")} prefix="R$" min={0} /></Field>
        <Field label="Tarifa fixa Shopee" hint="Por item vendido"><NumberInput value={s.shopee_fixed_fee} onChange={set("shopee_fixed_fee")} prefix="R$" min={0} /></Field>
        <Field label="Imposto sobre vendas" hint="0 como CPF. MEI usa DAS fixo"><NumberInput value={s.tax_pct} onChange={set("tax_pct")} suffix="%" min={0} /></Field>
      </div>
      <p className="mt-4 text-xs text-slate-400">
        As taxas da Shopee mudam com frequência e variam por tipo de conta: confira os valores atuais na Central do Vendedor.
        {JSON.stringify(s) !== JSON.stringify({ ...DEFAULT_SETTINGS, id: s.id }) && (
          <button className="ml-2 text-brand-600 hover:underline" onClick={() => setS({ ...DEFAULT_SETTINGS })}>Voltar aos valores padrão</button>
        )}
      </p>
    </Card>
  );
}

/** Lista editável genérica: cada linha é salva ao sair do campo. */
function EditableList<T extends { id: string; active: boolean }>({
  table,
  items,
  columns,
  make,
  usedBy,
}: {
  table: "printers" | "materials" | "packagings" | "cards";
  items: T[];
  columns: { label: string; render: (item: T, set: (patch: Partial<T>) => void) => ReactNode; className?: string }[];
  make: () => T;
  usedBy: (id: string) => boolean;
}) {
  const { save, remove } = useData();
  const [drafts, setDrafts] = useState<Record<string, T>>({});
  const rows = items.map((i) => drafts[i.id] ?? i);

  const set = (item: T) => (patch: Partial<T>) => setDrafts((d) => ({ ...d, [item.id]: { ...item, ...patch } }));
  const commit = async (id: string) => {
    const d = drafts[id];
    if (!d) return;
    await save(table, d as never);
    setDrafts(({ [id]: _, ...rest }) => rest);
  };

  return (
    <div className="space-y-3">
      {rows.map((item) => (
        <div
          key={item.id}
          className={`grid items-end gap-3 rounded-lg border border-slate-100 p-3 sm:grid-cols-[repeat(var(--cols),minmax(0,1fr))_auto] ${item.active ? "" : "opacity-50"}`}
          style={{ ["--cols" as string]: columns.length }}
          onBlur={() => void commit(item.id)}
        >
          {columns.map((c) => (
            <Field key={c.label} label={c.label} className={c.className}>{c.render(item, set(item))}</Field>
          ))}
          <div className="flex gap-1">
            <button
              className="btn-ghost px-2 text-xs"
              onClick={() => save(table, { ...item, active: !item.active } as never)}
              title={item.active ? "Esconder das listas" : "Reativar"}
            >
              {item.active ? "Desativar" : "Ativar"}
            </button>
            <button
              className="btn-danger px-2 text-xs"
              onClick={async () => {
                if (usedBy(item.id)) return notify("Já está em uso em lançamentos ou produtos. Desative em vez de apagar.");
                if (await confirmDelete("este item")) void remove(table, item.id);
              }}
            >
              Apagar
            </button>
          </div>
        </div>
      ))}
      <button className="btn-outline" onClick={() => save(table, make() as never)}>+ Adicionar</button>
    </div>
  );
}

function PrintersCard() {
  const { db } = useData();
  return (
    <Card title="Impressoras" hint="Desgaste/h = valor ÷ vida útil. Manutenção/h: bicos, mesa, correias… rateados por hora.">
      <EditableList<Printer>
        table="printers"
        items={db.printers}
        make={() => ({ id: uid(), name: "Nova impressora", power_w: 120, price: 0, life_hours: 5000, maintenance_per_hour: 0.3, active: true })}
        usedBy={(id) => db.products.some((p) => p.printer_id === id)}
        columns={[
          { label: "Nome", render: (x, set) => <input className="input" value={x.name} onChange={(e) => set({ name: e.target.value })} /> },
          { label: "Consumo médio", render: (x, set) => <NumberInput value={x.power_w} onChange={(v) => set({ power_w: v })} suffix="W" /> },
          { label: "Valor pago", render: (x, set) => <NumberInput value={x.price} onChange={(v) => set({ price: v })} prefix="R$" /> },
          { label: "Vida útil", render: (x, set) => <NumberInput value={x.life_hours} onChange={(v) => set({ life_hours: v })} suffix="h" /> },
          { label: "Manutenção/h", render: (x, set) => <NumberInput value={x.maintenance_per_hour} onChange={(v) => set({ maintenance_per_hour: v })} prefix="R$" /> },
        ]}
      />
    </Card>
  );
}

function MaterialsCard() {
  const { db } = useData();
  return (
    <Card title="Filamentos" hint="Preço por kg = valor do carretel com frete ÷ peso em kg.">
      <EditableList<Material>
        table="materials"
        items={db.materials}
        make={() => ({ id: uid(), name: "Novo filamento", kind: "PLA", color: "", price_per_kg: 100, active: true })}
        usedBy={(id) => db.products.some((p) => p.material_id === id)}
        columns={[
          { label: "Nome / marca", render: (x, set) => <input className="input" value={x.name} onChange={(e) => set({ name: e.target.value })} /> },
          {
            label: "Tipo",
            render: (x, set) => (
              <select className="input" value={x.kind} onChange={(e) => set({ kind: e.target.value })}>
                {["PLA", "PLA+", "PETG", "ABS", "ASA", "TPU", "Silk", "Resina", "Outro"].map((k) => <option key={k}>{k}</option>)}
              </select>
            ),
          },
          { label: "Cor", render: (x, set) => <input className="input" value={x.color} onChange={(e) => set({ color: e.target.value })} /> },
          { label: "Preço por kg", render: (x, set) => <NumberInput value={x.price_per_kg} onChange={(v) => set({ price_per_kg: v })} prefix="R$" /> },
        ]}
      />
    </Card>
  );
}

function PackagingsCard() {
  const { db } = useData();
  return (
    <Card title="Embalagens" hint="Custo por unidade: saquinho, caixa, plástico bolha, etiqueta, cartão de agradecimento…">
      <EditableList<Packaging>
        table="packagings"
        items={db.packagings}
        make={() => ({ id: uid(), name: "Nova embalagem", unit_cost: 1, active: true })}
        usedBy={(id) => db.products.some((p) => p.packaging_id === id)}
        columns={[
          { label: "Nome", render: (x, set) => <input className="input" value={x.name} onChange={(e) => set({ name: e.target.value })} /> },
          { label: "Custo unitário", render: (x, set) => <NumberInput value={x.unit_cost} onChange={(v) => set({ unit_cost: v })} prefix="R$" /> },
        ]}
      />
    </Card>
  );
}

function CardsCard() {
  const { db } = useData();
  const day = (v: number) => Math.min(31, Math.max(1, Math.round(v) || 1));
  return (
    <Card title="Cartões de crédito" hint="Com o fechamento e o vencimento, o sistema calcula em qual fatura cai cada compra.">
      <EditableList<CreditCard>
        table="cards"
        items={db.cards}
        make={() => ({ id: uid(), name: "Novo cartão", closing_day: 1, due_day: 10, active: true })}
        usedBy={(id) => db.entries.some((e) => e.card_id === id)}
        columns={[
          { label: "Nome do cartão", render: (x, set) => <input className="input" value={x.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Nubank" /> },
          { label: "Fecha dia", render: (x, set) => <NumberInput value={x.closing_day} onChange={(v) => set({ closing_day: day(v) })} min={1} step="1" /> },
          { label: "Vence dia", render: (x, set) => <NumberInput value={x.due_day} onChange={(v) => set({ due_day: day(v) })} min={1} step="1" /> },
        ]}
      />
    </Card>
  );
}

function BackupCard() {
  const { db, replaceAll, mode } = useData();

  function exportJson() {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `estudio-js-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson(f: File) {
    try {
      const data = JSON.parse(await f.text()) as Db;
      if (!data.settings || !Array.isArray(data.products)) throw new Error("arquivo não parece um backup do sistema");
      if (!(await ask("Substituir TODOS os dados atuais pelo backup?"))) return;
      await replaceAll(data);
      notify("Backup restaurado.");
    } catch (e) {
      notify(`Não foi possível restaurar: ${(e as Error).message}`);
    }
  }

  return (
    <Card title="Backup" hint={mode === "local" ? "No modo local os dados vivem só neste navegador. Exporte com frequência." : "Os dados estão no Supabase. O backup serve para guardar uma cópia ou migrar."}>
      <div className="flex flex-wrap gap-2">
        <button className="btn-outline" onClick={exportJson}>Exportar backup (.json)</button>
        <label className="btn-outline cursor-pointer">
          Restaurar backup
          <input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </label>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Produtos: {db.products.length} · Impressões: {db.movements.length} · Vendas: {db.sales.length} · Lançamentos: {db.entries.length} ·
        Valor médio filamento: {money(db.materials.reduce((t, m) => t + m.price_per_kg, 0) / (db.materials.length || 1))}/kg
      </p>
    </Card>
  );
}
