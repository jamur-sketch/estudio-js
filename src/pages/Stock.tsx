import { useMemo, useState } from "react";
import { useData } from "../lib/data";
import { productCost, stock } from "../lib/calc";
import { dateBR, money, number, today, uid } from "../lib/format";
import type { Movement } from "../lib/types";
import { Badge, Empty, Field, Modal, NumberInput, PageHeader, Stat, Table } from "../components/ui";
import { confirmDelete, notify } from "../components/dialog";


export default function Stock() {
  const { db, remove } = useData();
  const [tab, setTab] = useState<"estoque" | "historico">("estoque");
  const [form, setForm] = useState<null | "producao" | "ajuste">(null);
  const rows = useMemo(() => stock(db).filter((r) => r.product.active || r.quantity !== 0), [db]);
  const totalUnits = rows.reduce((t, r) => t + Math.max(0, r.quantity), 0);
  const totalValue = rows.reduce((t, r) => t + r.value, 0);
  const productName = (id: string) => db.products.find((p) => p.id === id)?.name ?? "(produto apagado)";
  const history = [...db.movements].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHeader
        title="Produção e estoque"
        subtitle="Cada impressão registrada entra no estoque pelo custo de produção"
        actions={
          <>
            <button className="btn-outline" onClick={() => setForm("ajuste")}>Ajuste</button>
            <button className="btn-primary" onClick={() => setForm("producao")}>+ Registrar impressão</button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Peças em estoque" value={number(totalUnits)} />
        <Stat label="Valor do estoque (custo)" value={money(totalValue)} />
        <Stat label="Produtos com estoque" value={rows.filter((r) => r.quantity > 0).length} />
      </div>

      <div className="mb-3 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm sm:inline-flex">
        {(["estoque", "historico"] as const).map((t) => (
          <button key={t} className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 font-medium ${tab === t ? "bg-white shadow-sm" : "text-slate-500"}`} onClick={() => setTab(t)}>
            {t === "estoque" ? "Estoque atual" : "Histórico"}
          </button>
        ))}
      </div>

      {tab === "estoque" ? (
        rows.length === 0 ? (
          <Empty>Cadastre produtos e registre impressões para formar o estoque.</Empty>
        ) : (
          <Table
            head={
              <tr>
                <th className="th">Produto</th>
                <th className="th num">Produzido</th>
                <th className="th num">Ajustes</th>
                <th className="th num">Vendido</th>
                <th className="th num">Em estoque</th>
                <th className="th num">Custo médio</th>
                <th className="th num">Valor</th>
              </tr>
            }
          >
            {rows.map((r) => (
              <tr key={r.product.id}>
                <td className="td font-medium text-slate-900">{r.product.name}</td>
                <td className="td num">{number(r.produced)}</td>
                <td className="td num">{r.adjusted ? number(r.adjusted) : "—"}</td>
                <td className="td num">{number(r.sold)}</td>
                <td className="td num">
                  {r.quantity < 0 ? <Badge tone="red">{number(r.quantity)}</Badge> : r.quantity === 0 ? <Badge>0</Badge> : <b>{number(r.quantity)}</b>}
                </td>
                <td className="td num">{money(r.avgCost)}</td>
                <td className="td num font-medium">{money(r.value)}</td>
              </tr>
            ))}
          </Table>
        )
      ) : history.length === 0 ? (
        <Empty>Nenhuma impressão registrada.</Empty>
      ) : (
        <Table
          head={
            <tr>
              <th className="th">Data</th>
              <th className="th">Produto</th>
              <th className="th">Tipo</th>
              <th className="th num">Qtd.</th>
              <th className="th num">Custo un.</th>
              <th className="th num">Total</th>
              <th className="th"></th>
            </tr>
          }
        >
          {history.map((m) => (
            <tr key={m.id}>
              <td className="td">{dateBR(m.date)}</td>
              <td className="td">
                {productName(m.product_id)}
                {m.notes && <p className="text-xs text-slate-400">{m.notes}</p>}
              </td>
              <td className="td">{m.kind === "producao" ? <Badge tone="brand">Impressão</Badge> : <Badge tone="amber">Ajuste</Badge>}</td>
              <td className="td num">{number(m.quantity)}</td>
              <td className="td num">{m.kind === "producao" ? money(m.unit_cost) : "—"}</td>
              <td className="td num">{m.kind === "producao" ? money(m.unit_cost * m.quantity) : "—"}</td>
              <td className="td text-right">
                <button className="btn-danger px-2 py-1 text-xs" onClick={async () => (await confirmDelete("este registro")) && remove("movements", m.id)}>Apagar</button>
              </td>
            </tr>
          ))}
        </Table>
      )}

      {form && <MovementForm kind={form} onClose={() => setForm(null)} />}
    </>
  );
}

function MovementForm({ kind, onClose }: { kind: "producao" | "ajuste"; onClose: () => void }) {
  const { db, save } = useData();
  const products = db.products.filter((p) => p.active);
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [date, setDate] = useState(today());
  const [prints, setPrints] = useState(1);
  const product = db.products.find((p) => p.id === productId);
  const [qty, setQty] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const units = qty ?? (kind === "producao" ? prints * (product?.units_per_print ?? 1) : 0);
  const cost = product ? productCost(product, db).production : 0;

  async function submit() {
    if (!product) return notify("Escolha um produto.");
    if (!units) return notify("Informe a quantidade.");
    const m: Movement = {
      id: uid(),
      date,
      product_id: product.id,
      kind,
      quantity: units,
      unit_cost: kind === "producao" ? Math.round(cost * 10000) / 10000 : 0,
      notes: notes.trim(),
    };
    await save("movements", m);
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={kind === "producao" ? "Registrar impressão" : "Ajuste de estoque"}>
      {products.length === 0 ? (
        <p className="text-sm text-slate-500">Cadastre um produto primeiro.</p>
      ) : (
        <div className="space-y-4">
          <Field label="Produto">
            <select className="input" value={productId} onChange={(e) => { setProductId(e.target.value); setQty(null); }}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            {kind === "producao" && (
              <Field label="Impressões (mesas)" hint={`${product?.units_per_print ?? 1} peça(s) por mesa`}>
                <NumberInput value={prints} onChange={(v) => { setPrints(Math.max(1, Math.round(v))); setQty(null); }} min={1} step="1" />
              </Field>
            )}
          </div>
          <Field
            label={kind === "producao" ? "Peças boas que entraram no estoque" : "Quantidade (+ entra, − sai)"}
            hint={kind === "ajuste" ? "Ex.: −1 para peça quebrada, brinde ou uso próprio" : "Se alguma falhou, diminua aqui"}
          >
            <NumberInput value={units} onChange={(v) => setQty(Math.round(v))} step="1" />
          </Field>
          <Field label="Observação"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={kind === "ajuste" ? "Motivo do ajuste" : "Opcional"} /></Field>
          {kind === "producao" && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              Custo de produção: <b>{money(cost)}</b> por peça · entra no estoque <b>{money(cost * units)}</b>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn-primary" onClick={submit}>Salvar</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
