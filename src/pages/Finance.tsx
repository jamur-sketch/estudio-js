import { useMemo, useState } from "react";
import { useData } from "../lib/data";
import { CATEGORIES, categoryOf } from "../lib/calc";
import { dateBR, money, monthLabel, thisMonth, today, uid } from "../lib/format";
import type { Entry } from "../lib/types";
import { Badge, Empty, Field, Modal, NumberInput, PageHeader, Stat, Table } from "../components/ui";
import { confirmDelete, notify } from "../components/dialog";


export default function Finance() {
  const { db, remove } = useData();
  const [month, setMonth] = useState(thisMonth());
  const [editing, setEditing] = useState<Entry | null>(null);

  const months = useMemo(() => {
    const set = new Set(db.entries.map((e) => e.date.slice(0, 7)));
    set.add(thisMonth());
    return [...set].sort().reverse();
  }, [db.entries]);

  const list = db.entries.filter((e) => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const out = list.filter((e) => e.kind === "despesa").reduce((t, e) => t + e.amount, 0);
  const inn = list.filter((e) => e.kind === "receita").reduce((t, e) => t + e.amount, 0);

  return (
    <>
      <PageHeader
        title="Despesas e receitas"
        subtitle="Tudo que entra ou sai além das vendas"
        actions={
          <>
            <button className="btn-outline" onClick={() => setEditing(blank("receita"))}>+ Receita</button>
            <button className="btn-primary" onClick={() => setEditing(blank("despesa"))}>+ Despesa</button>
          </>
        }
      />

      <select className="input mb-4 w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
        {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
      </select>

      <div className="mb-5 grid grid-cols-2 gap-3">
        <Stat label="Saídas no mês" value={money(out)} />
        <Stat label="Entradas no mês" value={money(inn)} />
      </div>

      {list.length === 0 ? (
        <Empty>Nenhum lançamento em {monthLabel(month)}.</Empty>
      ) : (
        <Table
          head={
            <tr>
              <th className="th">Data</th>
              <th className="th">Descrição</th>
              <th className="th">Categoria</th>
              <th className="th num">Valor</th>
              <th className="th"></th>
            </tr>
          }
        >
          {list.map((e) => {
            const c = categoryOf(e.category);
            return (
              <tr key={e.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setEditing({ ...e })}>
                <td className="td whitespace-nowrap">{dateBR(e.date)}</td>
                <td className="td">{e.description || "—"}</td>
                <td className="td">
                  {c?.label ?? e.category} {c && !c.dre && <Badge>só caixa</Badge>}
                </td>
                <td className={`td num font-medium ${e.kind === "receita" ? "text-emerald-700" : ""}`}>
                  {e.kind === "receita" ? "+" : "−"} {money(e.amount)}
                </td>
                <td className="td text-right">
                  <button className="btn-danger px-2 py-1 text-xs" onClick={async (ev) => { ev.stopPropagation(); if (await confirmDelete("este lançamento")) void remove("entries", e.id); }}>Apagar</button>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {editing && <EntryForm entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const blank = (kind: Entry["kind"]): Entry => ({
  id: uid(),
  date: today(),
  kind,
  category: kind === "despesa" ? "insumos" : "outras_receitas",
  description: "",
  amount: 0,
});

function EntryForm({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { db, save } = useData();
  const [e, setE] = useState(entry);
  const cats = CATEGORIES.filter((c) => c.kind === e.kind);
  const cat = categoryOf(e.category);
  const isNew = !db.entries.some((x) => x.id === e.id);

  async function submit() {
    if (!(e.amount > 0)) return notify("Informe o valor.");
    await save("entries", { ...e, description: e.description.trim() });
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={`${isNew ? "Nova" : "Editar"} ${e.kind}`}>
      <div className="space-y-4">
        <Field label="Categoria" hint={cat?.hint}>
          <select className="input" value={e.category} onChange={(ev) => setE({ ...e, category: ev.target.value })}>
            {cats.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Descrição"><input className="input" value={e.description} onChange={(ev) => setE({ ...e, description: ev.target.value })} placeholder={e.category === "retirada" ? "Ex.: retirada mensal" : ""} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data"><input className="input" type="date" value={e.date} onChange={(ev) => setE({ ...e, date: ev.target.value })} /></Field>
          <Field label="Valor"><NumberInput value={e.amount} onChange={(v) => setE({ ...e, amount: v })} prefix="R$" min={0} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={submit}>Salvar</button>
        </div>
      </div>
    </Modal>
  );
}
