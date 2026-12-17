import { useMemo, useState } from "react";
import { readSheet } from "read-excel-file/browser";
import { useData } from "../lib/data";
import { averageCost, directFees, feesFor, productCost, saleNet, shopeeFees } from "../lib/calc";
import { dateBR, money, monthLabel, number, thisMonth, today, uid } from "../lib/format";
import { FIELDS, autoMap, buildRows, findHeaderRow, parseCsv, type ImportRow, type Mapping } from "../lib/shopeeImport";
import type { Db, Sale, SaleChannel } from "../lib/types";
import { Badge, Empty, Field, Modal, NumberInput, PageHeader, Stat, Table } from "../components/ui";
import { confirmDelete, notify } from "../components/dialog";


const CHANNEL: Record<SaleChannel, string> = { shopee: "Shopee", direta: "Direta", outro: "Outro" };

/** Custo da peça no momento da venda: custo médio do estoque ou, sem produção, o custo da ficha. */
function costAt(db: Db, productId: string | null, date: string) {
  if (!productId) return 0;
  const p = db.products.find((x) => x.id === productId);
  return averageCost(productId, db.movements, date) ?? averageCost(productId, db.movements) ?? (p ? productCost(p, db).production : 0);
}

export default function Sales() {
  const { db, remove } = useData();
  const [month, setMonth] = useState(thisMonth());
  const [editing, setEditing] = useState<Sale | null>(null);
  const [importing, setImporting] = useState(false);

  const months = useMemo(() => {
    const set = new Set(db.sales.map((s) => s.date.slice(0, 7)));
    set.add(thisMonth());
    return [...set].sort().reverse();
  }, [db.sales]);

  const list = db.sales.filter((s) => s.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const ok = list.filter((s) => s.status !== "cancelada");
  const gross = ok.reduce((t, s) => t + s.gross, 0);
  const net = ok.reduce((t, s) => t + saleNet(s), 0);
  const profit = ok.reduce((t, s) => t + saleNet(s) - s.quantity * s.unit_cost, 0);
  const productName = (id: string | null) => db.products.find((p) => p.id === id)?.name;

  const newSale = (): Sale => {
    const p = db.products.find((x) => x.active);
    return {
      id: uid(), date: today(), channel: p?.channel === "direta" ? "direta" : "shopee", order_id: "", product_id: p?.id ?? null, description: "",
      quantity: 1, gross: p?.sale_price ?? 0, fees: p && p.channel !== "direta" ? feesFor(p.sale_price, { ...shopeeFees(db.settings), taxPct: 0 }).total : 0,
      shipping: 0, unit_cost: 0, status: "concluida",
    };
  };

  return (
    <>
      <PageHeader
        title="Vendas"
        actions={
          <>
            <button className="btn-outline" onClick={() => setImporting(true)}>Importar planilha Shopee</button>
            <button className="btn-primary" onClick={() => setEditing(newSale())}>+ Nova venda</button>
          </>
        }
      />

      <select className="input mb-4 w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
        {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
      </select>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Peças vendidas" value={number(ok.reduce((t, s) => t + s.quantity, 0))} />
        <Stat label="Faturamento bruto" value={money(gross)} />
        <Stat label="Recebido (após taxas)" value={money(net)} />
        <Stat label="Lucro bruto" value={money(profit)} tone={profit >= 0 ? "good" : "bad"} hint="Recebido − custo das peças" />
      </div>

      {list.length === 0 ? (
        <Empty>Nenhuma venda em {monthLabel(month)}.</Empty>
      ) : (
        <Table
          head={
            <tr>
              <th className="th">Data</th>
              <th className="th">Produto</th>
              <th className="th">Canal</th>
              <th className="th num">Qtd.</th>
              <th className="th num">Bruto</th>
              <th className="th num">Taxas + frete</th>
              <th className="th num">Recebido</th>
              <th className="th num">Lucro</th>
              <th className="th"></th>
            </tr>
          }
        >
          {list.map((s) => {
            const lucro = saleNet(s) - s.quantity * s.unit_cost;
            const cancelled = s.status === "cancelada";
            return (
              <tr key={s.id} className={`cursor-pointer hover:bg-slate-50 ${cancelled ? "text-slate-400 line-through" : ""}`} onClick={() => setEditing({ ...s })}>
                <td className="td whitespace-nowrap">{dateBR(s.date)}</td>
                <td className="td">
                  {productName(s.product_id) ?? <span className="text-amber-600">{s.description || "Sem produto"}</span>}
                  {s.order_id && <p className="text-xs text-slate-400">Pedido {s.order_id}</p>}
                </td>
                <td className="td">{cancelled ? <Badge tone="red">Cancelada</Badge> : <Badge tone={s.channel === "shopee" ? "brand" : "slate"}>{CHANNEL[s.channel]}</Badge>}</td>
                <td className="td num">{s.quantity}</td>
                <td className="td num">{money(s.gross)}</td>
                <td className="td num text-slate-500">{money(s.fees + s.shipping)}</td>
                <td className="td num">{money(saleNet(s))}</td>
                <td className={`td num font-medium ${lucro < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(lucro)}</td>
                <td className="td text-right">
                  <button className="btn-danger px-2 py-1 text-xs" onClick={async (e) => { e.stopPropagation(); if (await confirmDelete("esta venda")) void remove("sales", s.id); }}>Apagar</button>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {editing && <SaleForm sale={editing} onClose={() => setEditing(null)} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={(m) => { setImporting(false); setMonth(m); }} />}
    </>
  );
}

function SaleForm({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const { db, save } = useData();
  const [s, setS] = useState(sale);
  const [unitPrice, setUnitPrice] = useState(sale.quantity ? sale.gross / sale.quantity : sale.gross);
  const [feesTouched, setFeesTouched] = useState(db.sales.some((x) => x.id === sale.id));
  const isNew = !db.sales.some((x) => x.id === sale.id);

  const estimateFees = (price: number, qty: number, channel: SaleChannel) =>
    channel === "shopee" ? feesFor(price, { ...shopeeFees(db.settings), taxPct: 0 }).total * qty : feesFor(price, { ...directFees(db.settings), taxPct: 0 }).total * qty;

  const update = (patch: Partial<Sale>, price = unitPrice) => {
    setS((cur) => {
      const next = { ...cur, ...patch };
      next.gross = Math.round(price * next.quantity * 100) / 100;
      if (!feesTouched) next.fees = Math.round(estimateFees(price, next.quantity, next.channel) * 100) / 100;
      return next;
    });
  };

  async function submit() {
    if (!s.quantity) return notify("Informe a quantidade.");
    const unit_cost = Math.round(costAt(db, s.product_id, s.date) * 10000) / 10000;
    // ao editar, mantém o custo original para o DRE do mês não mudar sozinho
    await save("sales", { ...s, unit_cost: isNew || s.product_id !== sale.product_id ? unit_cost : s.unit_cost });
    onClose();
  }

  const net = s.gross - s.fees - s.shipping;
  const cost = s.quantity * (isNew ? costAt(db, s.product_id, s.date) : s.unit_cost);

  return (
    <Modal open onClose={onClose} title={isNew ? "Nova venda" : "Editar venda"}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data"><input className="input" type="date" value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} /></Field>
          <Field label="Canal">
            <select className="input" value={s.channel} onChange={(e) => update({ channel: e.target.value as SaleChannel })}>
              {Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Produto">
          <select
            className="input"
            value={s.product_id ?? ""}
            onChange={(e) => {
              const p = db.products.find((x) => x.id === e.target.value);
              const price = p?.sale_price || unitPrice;
              setUnitPrice(price);
              update({ product_id: p?.id ?? null, ...(isNew && p?.channel === "direta" ? { channel: "direta" as const } : {}) }, price);
            }}
          >
            <option value="">— sem produto cadastrado —</option>
            {db.products.filter((p) => p.active || p.id === s.product_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        {!s.product_id && <Field label="Descrição"><input className="input" value={s.description} onChange={(e) => setS({ ...s, description: e.target.value })} /></Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantidade"><NumberInput value={s.quantity} onChange={(v) => update({ quantity: Math.max(1, Math.round(v)) })} min={1} step="1" /></Field>
          <Field label="Preço unitário"><NumberInput value={unitPrice} onChange={(v) => { setUnitPrice(v); update({}, v); }} prefix="R$" min={0} /></Field>
          <Field label="Taxas do canal" hint={feesTouched ? "Valor informado" : "Estimado pelas configurações"}>
            <NumberInput value={s.fees} onChange={(v) => { setFeesTouched(true); setS({ ...s, fees: v }); }} prefix="R$" min={0} />
          </Field>
          <Field label="Frete pago por você"><NumberInput value={s.shipping} onChange={(v) => setS({ ...s, shipping: v })} prefix="R$" min={0} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nº do pedido"><input className="input" value={s.order_id} onChange={(e) => setS({ ...s, order_id: e.target.value })} /></Field>
          <Field label="Situação">
            <select className="input" value={s.status} onChange={(e) => setS({ ...s, status: e.target.value as Sale["status"] })}>
              <option value="concluida">Concluída</option>
              <option value="cancelada">Cancelada / devolvida</option>
            </select>
          </Field>
        </div>
        <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          Recebido <b>{money(net)}</b> − custo das peças <b>{money(cost)}</b> = lucro{" "}
          <b className={net - cost < 0 ? "text-red-600" : "text-emerald-700"}>{money(net - cost)}</b>
          {s.product_id && <p className="mt-1 text-xs text-slate-400">A venda dá baixa de {s.quantity} peça(s) no estoque.</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={submit}>Salvar</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: (month: string) => void }) {
  const { db, save } = useData();
  const [raw, setRaw] = useState<unknown[][] | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [skipCancelled, setSkipCancelled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(f: File) {
    setError(null);
    try {
      const rows: unknown[][] = /\.csv$/i.test(f.name) ? parseCsv(await f.text()) : ((await readSheet(f)) as unknown[][]);
      const h = findHeaderRow(rows);
      setRaw(rows);
      setHeaderRow(h);
      setMapping(autoMap(rows[h] ?? []));
    } catch (e) {
      setError(`Não consegui ler o arquivo: ${(e as Error).message}`);
    }
  }

  const headers = raw?.[headerRow] ?? [];
  const missing = FIELDS.filter((f) => f.required && mapping[f.key] == null);
  const parsed: ImportRow[] = useMemo(
    () => (raw && missing.length === 0 ? buildRows(raw, headerRow, mapping, db.products, db.settings) : []),
    [raw, headerRow, mapping, db.products, db.settings, missing.length],
  );
  const existing = useMemo(() => new Set(db.sales.filter((s) => s.order_id).map((s) => `${s.order_id}|${s.description}`)), [db.sales]);
  const rows = parsed.map((r) => ({
    ...r,
    product_id: overrides[r.sku || r.name] !== undefined ? overrides[r.sku || r.name] || null : r.product_id,
    duplicate: existing.has(`${r.order_id}|${r.name}`),
  }));
  const toImport = rows.filter((r) => !r.duplicate && r.date && !(skipCancelled && r.cancelled));
  const unmatched = [...new Map(rows.filter((r) => !r.product_id).map((r) => [r.sku || r.name, r])).values()];

  async function confirmImport() {
    setBusy(true);
    try {
      const sales: Sale[] = toImport.map((r) => ({
        id: uid(),
        date: r.date,
        channel: "shopee",
        order_id: r.order_id,
        product_id: r.product_id,
        description: r.name,
        quantity: r.quantity,
        gross: r.gross,
        fees: r.fees,
        shipping: r.shipping,
        unit_cost: Math.round(costAt(db, r.product_id, r.date) * 10000) / 10000,
        status: r.cancelled ? "cancelada" : "concluida",
      }));
      await save("sales", sales);
      const last = sales.map((s) => s.date).sort().pop();
      onDone(last ? last.slice(0, 7) : thisMonth());
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Importar pedidos da Shopee" wide>
      {!raw ? (
        <div className="space-y-4 text-sm text-slate-600">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Na Central do Vendedor, abra <b>Meus Pedidos</b>.</li>
            <li>Filtre o período e clique em <b>Exportar</b>. Baixe o arquivo .xlsx quando ficar pronto.</li>
            <li>Escolha o arquivo abaixo. Pedidos já importados são ignorados.</li>
          </ol>
          <input type="file" accept=".xlsx,.csv" className="input" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          {error && <p className="text-red-600">{error}</p>}
          <p className="text-xs text-slate-400">Dica: cadastre nos produtos o mesmo SKU usado no anúncio da Shopee para que as vendas se liguem sozinhas.</p>
        </div>
      ) : (
        <div className="space-y-5">
          <details open={missing.length > 0} className="rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">
              Colunas da planilha {missing.length > 0 ? <Badge tone="red">faltam {missing.length}</Badge> : <Badge tone="green">ok</Badge>}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {FIELDS.map((f) => (
                <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`}>
                  <select className="input" value={mapping[f.key] ?? ""} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) })}>
                    <option value="">—</option>
                    {headers.map((h, i) => <option key={i} value={i}>{String(h ?? `Coluna ${i + 1}`)}</option>)}
                  </select>
                </Field>
              ))}
            </div>
          </details>

          {unmatched.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="mb-3 text-sm font-semibold text-slate-700">Itens sem produto ligado ({unmatched.length})</p>
              <div className="space-y-2">
                {unmatched.map((r) => (
                  <div key={r.sku || r.name} className="grid items-center gap-2 sm:grid-cols-2">
                    <p className="truncate text-sm">{r.name} {r.sku && <span className="text-slate-400">· {r.sku}</span>}</p>
                    <select className="input" value={overrides[r.sku || r.name] ?? ""} onChange={(e) => setOverrides({ ...overrides, [r.sku || r.name]: e.target.value })}>
                      <option value="">Importar sem produto (não baixa estoque)</option>
                      {db.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {rows.length > 0 && (
            <>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={skipCancelled} onChange={(e) => setSkipCancelled(e.target.checked)} /> Ignorar pedidos cancelados
              </label>
              <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr><th className="th">Data</th><th className="th">Pedido</th><th className="th">Item</th><th className="th num">Qtd</th><th className="th num">Bruto</th><th className="th num">Taxas</th><th className="th"></th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.key} className={r.duplicate || (skipCancelled && r.cancelled) ? "text-slate-300" : ""}>
                        <td className="td">{r.date ? dateBR(r.date) : <Badge tone="red">sem data</Badge>}</td>
                        <td className="td">{r.order_id}</td>
                        <td className="td max-w-[220px] truncate">{r.name}</td>
                        <td className="td num">{r.quantity}</td>
                        <td className="td num">{money(r.gross)}</td>
                        <td className="td num">{money(r.fees)}{r.feesEstimated && "*"}</td>
                        <td className="td">{r.duplicate ? <Badge>já importado</Badge> : r.cancelled ? <Badge tone="red">cancelado</Badge> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.some((r) => r.feesEstimated) && <p className="text-xs text-slate-400">* Planilha sem colunas de taxa: estimei pelas taxas das Configurações.</p>}
            </>
          )}

          <div className="flex items-center justify-between gap-2">
            <button className="btn-ghost" onClick={() => setRaw(null)}>Outro arquivo</button>
            <button className="btn-primary" disabled={busy || toImport.length === 0} onClick={confirmImport}>
              Importar {toImport.length} {toImport.length === 1 ? "item" : "itens"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
