import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../lib/data";
import { isOpen, queueFilamentNeeds, queueLine, suggestions, type QueueLine, type Suggestion } from "../lib/calc";
import { dateBR, number, today, uid } from "../lib/format";
import type { QueueItem } from "../lib/types";
import { Badge, Empty, Field, Modal, NumberInput, PageHeader, Stat } from "../components/ui";
import { ask, notify } from "../components/dialog";
import { MovementForm } from "./Stock";

const hoursLabel = (h: number) => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm ? `${hh}h${String(mm).padStart(2, "0")}` : `${hh}h`;
};
const gramsLabel = (g: number) => (g >= 1000 ? `${number(Math.round(g / 10) / 100)} kg` : `${number(Math.round(g))} g`);

export default function Queue() {
  const { db, save, remove } = useData();
  const [editing, setEditing] = useState<QueueItem | null>(null);
  const [finishing, setFinishing] = useState<QueueLine | null>(null);

  const open = useMemo(
    () =>
      db.queue
        .filter(isOpen)
        .sort((a, b) => (a.status === b.status ? a.position - b.position : a.status === "imprimindo" ? -1 : 1))
        .map((q) => queueLine(q, db)),
    [db],
  );
  const done = useMemo(
    () => db.queue.filter((q) => q.status === "concluida").sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? "")).slice(0, 8),
    [db.queue],
  );
  const sugg = useMemo(() => suggestions(db), [db]);
  const needs = useMemo(() => queueFilamentNeeds(db), [db]);
  const totalHours = open.reduce((t, l) => t + l.hours, 0);
  const totalPrints = open.reduce((t, l) => t + l.prints, 0);
  const nextPos = () => Math.max(0, ...db.queue.map((q) => q.position)) + 1;

  const newItem = (productId = db.products.find((p) => p.active)?.id ?? "", quantity = 1, order_ref = ""): QueueItem => ({
    id: uid(), created_at: today(), product_id: productId, quantity, due_date: null, order_ref, notes: "",
    status: "pendente", position: nextPos(), movement_id: null, done_at: null,
  });

  async function addSuggestions(list: Suggestion[]) {
    let pos = nextPos();
    await save("queue", list.map((s) => ({ ...newItem(s.product.id, s.quantity, "Repor estoque"), position: pos++ })));
  }

  async function move(line: QueueLine, dir: -1 | 1) {
    const pending = open.filter((l) => l.item.status === line.item.status);
    const i = pending.findIndex((l) => l.item.id === line.item.id);
    const other = pending[i + dir];
    if (!other) return;
    await save("queue", [
      { ...line.item, position: other.item.position },
      { ...other.item, position: line.item.position },
    ]);
  }

  async function sortByDue() {
    const sorted = [...open].sort((a, b) => (a.item.due_date ?? "9999").localeCompare(b.item.due_date ?? "9999") || a.item.position - b.item.position);
    await save("queue", sorted.map((l, i) => ({ ...l.item, position: i + 1 })));
  }

  async function cancel(item: QueueItem) {
    if (!(await ask("Tirar este item da fila?"))) return;
    await remove("queue", item.id);
  }

  return (
    <>
      <PageHeader
        title="Fila de impressão"
        subtitle="O que imprimir, em que ordem e quanto vai levar"
        actions={
          <>
            {open.some((l) => l.item.due_date) && <button className="btn-outline" onClick={sortByDue}>Ordenar por prazo</button>}
            <button className="btn-primary" onClick={() => (db.products.some((p) => p.active) ? setEditing(newItem()) : notify("Cadastre um produto primeiro."))}>+ Adicionar à fila</button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Itens na fila" value={open.length} hint={`${open.reduce((t, l) => t + l.item.quantity, 0)} peças`} />
        <Stat label="Mesas para imprimir" value={totalPrints} />
        <Stat label="Tempo de impressão" value={hoursLabel(totalHours)} hint={totalHours > 24 ? `≈ ${number(Math.round((totalHours / 24) * 10) / 10)} dias de máquina` : undefined} />
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Filamento necessário</p>
          {needs.length === 0 ? (
            <p className="mt-1 text-xl font-bold text-slate-900">—</p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-sm">
              {needs.map((n) => (
                <li key={n.material?.id ?? "x"} className={n.short ? "text-red-600" : "text-slate-700"}>
                  <b className="tabular-nums">{gramsLabel(n.grams)}</b> {n.material?.name ?? "sem filamento"}
                  {n.tracked && <span className="text-xs text-slate-400"> · tem {gramsLabel(Math.max(0, n.available))}</span>}
                  {n.short && <span className="text-xs"> · falta comprar</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {sugg.length > 0 && (
        <section className="mb-5 rounded-xl border border-brand-200 bg-brand-50 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900">Sugestões para imprimir</p>
              <p className="text-xs text-slate-500">Produtos abaixo do estoque mínimo ou vendidos sem estoque, já descontando o que está na fila.</p>
            </div>
            {sugg.length > 1 && <button className="btn-outline" onClick={() => addSuggestions(sugg)}>Adicionar todas</button>}
          </div>
          <ul className="space-y-2">
            {sugg.map((s) => (
              <li key={s.product.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
                <span>
                  <b className="text-slate-900">{s.product.name}</b>
                  <span className="text-slate-500"> · estoque {s.stock}{s.min > 0 && ` (mín. ${s.min})`}{s.queued > 0 && ` · ${s.queued} na fila`}</span>
                </span>
                <button className="btn-ghost px-2 py-1 text-brand-700" onClick={() => addSuggestions([s])}>+ {s.quantity} peças</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {open.length === 0 ? (
        <Empty>
          A fila está vazia. Adicione o que precisa imprimir, por exemplo os itens de um pedido da Shopee.
          <br />
          <span className="text-xs">Dica: defina um <Link to="/produtos" className="text-brand-600 hover:underline">estoque mínimo</Link> nos produtos para receber sugestões automáticas.</span>
        </Empty>
      ) : (
        <ol className="space-y-2">
          {open.map((l, i) => (
            <QueueCard
              key={l.item.id}
              line={l}
              index={i + 1}
              first={i === 0 || open[i - 1].item.status !== l.item.status}
              last={i === open.length - 1 || open[i + 1].item.status !== l.item.status}
              onUp={() => move(l, -1)}
              onDown={() => move(l, 1)}
              onStart={() => save("queue", { ...l.item, status: l.item.status === "imprimindo" ? "pendente" : "imprimindo" })}
              onFinish={() => (l.product ? setFinishing(l) : notify("O produto deste item foi apagado."))}
              onEdit={() => setEditing({ ...l.item })}
              onCancel={() => cancel(l.item)}
            />
          ))}
        </ol>
      )}

      {done.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium text-slate-500">Concluídos recentemente</summary>
          <ul className="mt-2 space-y-1 text-sm text-slate-500">
            {done.map((q) => (
              <li key={q.id}>
                ✓ {db.products.find((p) => p.id === q.product_id)?.name ?? "(produto apagado)"} · {q.quantity} peças
                {q.order_ref && ` · ${q.order_ref}`} · {q.done_at && dateBR(q.done_at)}
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && <ItemForm item={editing} onClose={() => setEditing(null)} />}
      {finishing && (
        <MovementForm
          kind="producao"
          preset={{ productId: finishing.item.product_id, prints: finishing.prints, units: finishing.prints * Math.max(1, finishing.product?.units_per_print ?? 1), notes: finishing.item.order_ref }}
          onClose={() => setFinishing(null)}
          onSaved={(m) => save("queue", { ...finishing.item, status: "concluida", movement_id: m.id, done_at: m.date })}
        />
      )}
    </>
  );
}

function QueueCard({
  line, index, first, last, onUp, onDown, onStart, onFinish, onEdit, onCancel,
}: {
  line: QueueLine; index: number; first: boolean; last: boolean;
  onUp: () => void; onDown: () => void; onStart: () => void; onFinish: () => void; onEdit: () => void; onCancel: () => void;
}) {
  const { db } = useData();
  const { item, product } = line;
  const printing = item.status === "imprimindo";
  const material = db.materials.find((m) => m.id === product?.material_id);
  const due = item.due_date;
  const dueTone = due && due < today() ? "red" : due === today() ? "amber" : "slate";

  return (
    <li className={`card flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap ${printing ? "border-brand-500" : ""}`}>
      <div className="flex flex-col">
        <button className="btn-ghost h-6 px-2 py-0 text-xs" disabled={first} onClick={onUp} aria-label="Subir">▲</button>
        <button className="btn-ghost h-6 px-2 py-0 text-xs" disabled={last} onClick={onDown} aria-label="Descer">▼</button>
      </div>
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${printing ? "bg-brand-600 text-black" : "bg-slate-100 text-slate-600"}`}>
        {printing ? "▶" : index}
      </span>
      <button className="min-w-0 flex-1 text-left" onClick={onEdit}>
        <p className="truncate font-medium text-slate-900">
          {product?.name ?? "(produto apagado)"} <span className="text-slate-500">× {item.quantity}</span>
        </p>
        <p className="text-xs text-slate-500">
          {line.prints} {line.prints === 1 ? "mesa" : "mesas"} · {hoursLabel(line.hours)} · {gramsLabel(line.grams)}
          {material && ` de ${material.name}${material.color ? ` ${material.color}` : ""}`}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {printing && <Badge tone="brand">Imprimindo</Badge>}
          {due && <Badge tone={dueTone}>Prazo {dateBR(due)}</Badge>}
          {item.order_ref && <Badge>{item.order_ref}</Badge>}
          {item.notes && <span className="text-xs text-slate-400">{item.notes}</span>}
        </div>
      </button>
      <div className="flex w-full gap-1 sm:w-auto">
        <button className="btn-outline flex-1 px-3 py-1.5 sm:flex-none" onClick={onStart}>{printing ? "Pausar" : "Iniciar"}</button>
        <button className="btn-primary flex-1 px-3 py-1.5 sm:flex-none" onClick={onFinish}>Concluir</button>
        <button className="btn-danger px-2 py-1.5 text-xs" onClick={onCancel} aria-label="Tirar da fila">✕</button>
      </div>
    </li>
  );
}

function ItemForm({ item, onClose }: { item: QueueItem; onClose: () => void }) {
  const { db, save } = useData();
  const [q, setQ] = useState(item);
  const products = db.products.filter((p) => p.active || p.id === item.product_id);
  const line = queueLine(q, db);
  const isNew = !db.queue.some((x) => x.id === item.id);

  async function submit() {
    if (!line.product) return notify("Escolha um produto.");
    if (!(q.quantity > 0)) return notify("Informe a quantidade.");
    await save("queue", { ...q, order_ref: q.order_ref.trim(), notes: q.notes.trim() });
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={isNew ? "Adicionar à fila" : "Editar item da fila"}>
      <div className="space-y-4">
        <Field label="Produto">
          <select className="input" value={q.product_id} onChange={(e) => setQ({ ...q, product_id: e.target.value })}>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Peças" hint={line.product ? `${line.product.units_per_print} por mesa` : undefined}>
            <NumberInput value={q.quantity} onChange={(v) => setQ({ ...q, quantity: Math.max(1, Math.round(v)) })} min={1} step="1" autoFocus />
          </Field>
          <Field label="Prazo" hint="Opcional">
            <input className="input" type="date" value={q.due_date ?? ""} onChange={(e) => setQ({ ...q, due_date: e.target.value || null })} />
          </Field>
        </div>
        <Field label="Pedido / cliente" hint="Ex.: nº do pedido na Shopee">
          <input className="input" value={q.order_ref} onChange={(e) => setQ({ ...q, order_ref: e.target.value })} />
        </Field>
        <Field label="Observação"><input className="input" value={q.notes} onChange={(e) => setQ({ ...q, notes: e.target.value })} placeholder="Cor, personalização…" /></Field>
        {line.product && (
          <div className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
            {line.prints} {line.prints === 1 ? "mesa" : "mesas"} · {hoursLabel(line.hours)} de impressão · {gramsLabel(line.grams)} de filamento
            {line.prints * line.product.units_per_print > q.quantity && (
              <p className="mt-1 text-xs text-slate-400">A última mesa tem espaço para mais {line.prints * line.product.units_per_print - q.quantity} peça(s), que podem ir para o estoque.</p>
            )}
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
