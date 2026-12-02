import { useMemo, useState } from "react";
import { useData } from "../lib/data";
import { CATEGORIES, categoryOf } from "../lib/calc";
import { dateBR, money, monthLabel, thisMonth, today } from "../lib/format";
import { PAYMENT_METHODS, addMonths, allowsInstallments, buildInstallments, paymentLabel, purchaseOf, type Purchase } from "../lib/installments";
import type { Entry } from "../lib/types";
import { Badge, Empty, Field, Modal, NumberInput, PageHeader, Stat, Table } from "../components/ui";
import { ask, notify } from "../components/dialog";

export default function Finance() {
  const { db, remove } = useData();
  const [month, setMonth] = useState(thisMonth());
  const [editing, setEditing] = useState<{ purchase: Purchase; rows: Entry[] } | null>(null);

  const months = useMemo(() => {
    const set = new Set(db.entries.map((e) => e.date.slice(0, 7)));
    set.add(thisMonth());
    return [...set].sort().reverse();
  }, [db.entries]);

  const list = db.entries.filter((e) => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const out = list.filter((e) => e.kind === "despesa").reduce((t, e) => t + e.amount, 0);
  const inn = list.filter((e) => e.kind === "receita").reduce((t, e) => t + e.amount, 0);
  const upcoming = db.entries.filter((e) => e.kind === "despesa" && e.date > today());
  const upcomingTotal = upcoming.reduce((t, e) => t + e.amount, 0);

  async function removeEntry(e: Entry) {
    const { rows } = purchaseOf(e, db.entries);
    const msg = rows.length > 1 ? `Apagar a compra inteira (${rows.length} parcelas)? Isso não pode ser desfeito.` : "Apagar este lançamento? Isso não pode ser desfeito.";
    if (!(await ask(msg))) return;
    for (const r of rows) await remove("entries", r.id);
  }

  return (
    <>
      <PageHeader
        title="Despesas e receitas"
        subtitle="Tudo que entra ou sai além das vendas"
        actions={
          <>
            <button className="btn-outline" onClick={() => setEditing({ purchase: blank("receita"), rows: [] })}>+ Receita</button>
            <button className="btn-primary" onClick={() => setEditing({ purchase: blank("despesa"), rows: [] })}>+ Despesa</button>
          </>
        }
      />

      <select className="input mb-4 w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
        {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
      </select>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Saídas no mês" value={money(out)} hint="Parcelas que vencem no mês" />
        <Stat label="Entradas no mês" value={money(inn)} />
        <Stat label="Parcelas a pagar" value={money(upcomingTotal)} hint={upcoming.length ? `${upcoming.length} parcela(s) depois de hoje` : "Nada pendente"} />
      </div>

      {list.length === 0 ? (
        <Empty>Nenhum lançamento em {monthLabel(month)}.</Empty>
      ) : (
        <Table
          head={
            <tr>
              <th className="th">Vencimento</th>
              <th className="th">Descrição</th>
              <th className="th">Pagamento</th>
              <th className="th">Categoria</th>
              <th className="th num">Valor</th>
              <th className="th"></th>
            </tr>
          }
        >
          {list.map((e) => {
            const c = categoryOf(e.category);
            const bought = e.competence_date && e.competence_date !== e.date ? e.competence_date : null;
            return (
              <tr key={e.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setEditing(purchaseOf(e, db.entries))}>
                <td className="td whitespace-nowrap">{dateBR(e.date)}</td>
                <td className="td">
                  {e.description || "—"}
                  {bought && <p className="text-xs text-slate-400">Compra em {dateBR(bought)}</p>}
                </td>
                <td className="td whitespace-nowrap">
                  {paymentLabel(e.payment_method) || <span className="text-slate-400">—</span>}
                  {e.installments > 1 && <Badge tone="brand">{e.installment}/{e.installments}</Badge>}
                </td>
                <td className="td">
                  {c?.label ?? e.category} {c && !c.dre && <Badge>só caixa</Badge>}
                </td>
                <td className={`td num whitespace-nowrap font-medium ${e.kind === "receita" ? "text-emerald-700" : ""}`}>
                  {e.kind === "receita" ? "+" : "−"} {money(e.amount)}
                </td>
                <td className="td text-right">
                  <button className="btn-danger px-2 py-1 text-xs" onClick={(ev) => { ev.stopPropagation(); void removeEntry(e); }}>Apagar</button>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {editing && <EntryForm initial={editing.purchase} rows={editing.rows} onClose={() => setEditing(null)} />}
    </>
  );
}

const blank = (kind: Entry["kind"]): Purchase => ({
  kind,
  category: kind === "despesa" ? "insumos" : "outras_receitas",
  description: "",
  payment_method: "pix",
  total: 0,
  installments: 1,
  purchaseDate: today(),
  firstDue: today(),
});

function EntryForm({ initial, rows, onClose }: { initial: Purchase; rows: Entry[]; onClose: () => void }) {
  const { save, remove } = useData();
  const [p, setP] = useState(initial);
  // 1ª parcela acompanha a data da compra até o usuário mexer nela
  const [dueTouched, setDueTouched] = useState(rows.length > 0);
  const isNew = rows.length === 0;
  const cats = CATEGORIES.filter((c) => c.kind === p.kind);
  const cat = categoryOf(p.category);
  const canSplit = allowsInstallments(p.payment_method);
  const n = canSplit ? Math.max(1, p.installments) : 1;
  const preview = p.total > 0 ? buildInstallments({ ...p, installments: n }) : [];

  const defaultDue = (method: string, date: string) => (method === "credito" ? addMonths(date, 1) : date);
  const update = (patch: Partial<Purchase>) =>
    setP((cur) => {
      const next = { ...cur, ...patch };
      if (!dueTouched) next.firstDue = defaultDue(next.payment_method, next.purchaseDate);
      return next;
    });

  async function submit() {
    if (!(p.total > 0)) return notify("Informe o valor.");
    const fresh = buildInstallments({ ...p, description: p.description.trim(), installments: n });
    for (const r of rows) await remove("entries", r.id);
    await save("entries", fresh);
    onClose();
  }

  const placeholder = p.category === "insumos" ? "Ex.: PETG preto 1 kg" : p.category === "retirada" ? "Ex.: retirada mensal" : "";

  return (
    <Modal open onClose={onClose} title={`${isNew ? "Nova" : "Editar"} ${p.kind}`}>
      <div className="space-y-4">
        <Field label="Categoria" hint={cat?.hint}>
          <select className="input" value={p.category} onChange={(ev) => update({ category: ev.target.value })}>
            {cats.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Descrição"><input className="input" value={p.description} onChange={(ev) => update({ description: ev.target.value })} placeholder={placeholder} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={p.kind === "despesa" ? "Data da compra" : "Data"}>
            <input className="input" type="date" value={p.purchaseDate} onChange={(ev) => ev.target.value && update({ purchaseDate: ev.target.value })} />
          </Field>
          <Field label="Valor total"><NumberInput value={p.total} onChange={(v) => update({ total: v })} prefix="R$" min={0} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={p.kind === "despesa" ? "Forma de pagamento" : "Forma de recebimento"}>
            <select className="input" value={p.payment_method} onChange={(ev) => update({ payment_method: ev.target.value })}>
              {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </Field>
          {canSplit && (
            <Field label="Parcelas">
              <select className="input" value={n} onChange={(ev) => update({ installments: Number(ev.target.value) })}>
                {Array.from({ length: 24 }, (_, i) => i + 1).map((k) => (
                  <option key={k} value={k}>{k === 1 ? "À vista" : `${k}×${p.total > 0 ? ` de ${money(p.total / k)}` : ""}`}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {(canSplit || p.firstDue !== p.purchaseDate) && (
          <Field
            label={n > 1 ? "1ª parcela vence em" : "Vence em"}
            hint={p.payment_method === "credito" ? "Data da fatura em que a 1ª parcela cai" : undefined}
          >
            <input className="input" type="date" value={p.firstDue} onChange={(ev) => { if (!ev.target.value) return; setDueTouched(true); setP({ ...p, firstDue: ev.target.value }); }} />
          </Field>
        )}

        {n > 1 && preview.length > 0 && (
          <div className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
            <p>
              <b>{n}× de {money(preview[0].amount)}</b>, de {monthLabel(preview[0].date.slice(0, 7))} a {monthLabel(preview[n - 1].date.slice(0, 7))}.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Cada parcela sai do caixa no mês em que vence.
              {cat?.dre ? ` No DRE a despesa conta inteira (${money(p.total)}) em ${monthLabel(p.purchaseDate.slice(0, 7))}.` : " Esta categoria não entra no DRE."}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={submit}>Salvar</button>
        </div>
      </div>
    </Modal>
  );
}
