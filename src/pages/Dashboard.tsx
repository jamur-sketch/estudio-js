import { Link } from "react-router-dom";
import { useData } from "../lib/data";
import { analyzePrice, dre, productFees, filamentStock, isOpen, productCost, saleNet, stock, suggestions } from "../lib/calc";
import { money, monthLabel, percent, thisMonth, today } from "../lib/format";
import { PageHeader, Stat } from "../components/ui";

function prevMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export default function Dashboard() {
  const { db } = useData();
  const month = thisMonth();
  const cur = dre(month, db);
  const prev = dre(prevMonth(month), db);
  const st = stock(db);
  const stockValue = st.reduce((t, r) => t + r.value, 0);
  const stockUnits = st.reduce((t, r) => t + Math.max(0, r.quantity), 0);

  // alertas
  const negative = st.filter((r) => r.quantity < 0);
  const belowMin = db.products
    .filter((p) => p.active && p.sale_price > 0)
    .map((p) => ({ p, a: analyzePrice(productCost(p, db).total, productFees(p.channel, db.settings), db.settings.target_margin_pct, p.sale_price) }))
    .filter(({ a }) => a.current && a.current.profit < 0);
  const lowFilament = filamentStock(db).filter((r) => r.low && r.material.active);
  const queueOpen = db.queue.filter(isOpen);
  const overdue = queueOpen.filter((q) => q.due_date && q.due_date < today()).length;
  const toSuggest = suggestions(db).length;
  const unlinked = db.sales.filter((s) => !s.product_id && s.status !== "cancelada" && s.date.startsWith(month)).length;

  // mais vendidos no mês
  const top = new Map<string, { name: string; qty: number; profit: number }>();
  for (const s of db.sales) {
    if (!s.date.startsWith(month) || s.status === "cancelada") continue;
    const name = db.products.find((p) => p.id === s.product_id)?.name ?? s.description ?? "Sem produto";
    const k = s.product_id ?? name;
    const row = top.get(k) ?? { name, qty: 0, profit: 0 };
    row.qty += s.quantity;
    row.profit += saleNet(s) - s.quantity * s.unit_cost;
    top.set(k, row);
  }
  const topList = [...top.values()].sort((a, b) => b.profit - a.profit).slice(0, 5);

  const delta = (a: number, b: number) => (b ? `${a >= b ? "▲" : "▼"} ${percent(Math.abs(((a - b) / Math.abs(b)) * 100))} vs ${monthLabel(prevMonth(month))}` : undefined);

  return (
    <>
      <PageHeader title={`Resumo de ${monthLabel(month)}`} subtitle="Estúdio JS" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Faturamento bruto" value={money(cur.grossRevenue)} hint={delta(cur.grossRevenue, prev.grossRevenue)} />
        <Stat label="Lucro bruto" value={money(cur.grossProfit)} hint={cur.netRevenue ? `margem ${percent((cur.grossProfit / cur.grossRevenue) * 100)}` : undefined} />
        <Stat label="Resultado do mês" value={money(cur.netResult)} tone={cur.netResult >= 0 ? "good" : "bad"} hint="Depois das despesas" />
        <Stat label="Estoque a custo" value={money(stockValue)} hint={`${stockUnits} peças`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <p className="mb-3 font-semibold text-slate-800">Mais lucrativos no mês</p>
          {topList.length === 0 ? (
            <p className="text-sm text-slate-500">Sem vendas ainda. <Link to="/vendas" className="text-brand-600 hover:underline">Registrar ou importar vendas</Link></p>
          ) : (
            <ul className="space-y-2">
              {topList.map((t) => (
                <li key={t.name} className="flex items-center justify-between text-sm">
                  <span className="truncate">{t.name} <span className="text-slate-400">· {t.qty} un</span></span>
                  <span className={`tabular-nums font-medium ${t.profit < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(t.profit)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-5">
          <p className="mb-3 font-semibold text-slate-800">Atenção</p>
          <ul className="space-y-2 text-sm">
            {belowMin.map(({ p, a }) => (
              <li key={p.id} className="text-red-700">
                <Link to="/produtos" className="hover:underline"><b>{p.name}</b> vendido a {money(p.sale_price)} dá prejuízo ({p.channel === "direta" ? "venda direta" : "Shopee"}): mínimo {money(a.minPrice)}.</Link>
              </li>
            ))}
            {negative.map((r) => (
              <li key={r.product.id} className="text-amber-700">
                <Link to="/estoque" className="hover:underline"><b>{r.product.name}</b> está com estoque negativo ({r.quantity}). Registre a impressão.</Link>
              </li>
            ))}
            {lowFilament.map((r) => (
              <li key={r.material.id} className="text-amber-700">
                <Link to="/estoque" className="hover:underline"><b>{r.material.name}{r.material.color && ` ${r.material.color}`}</b> está acabando: {Math.max(0, Math.round(r.grams))} g.</Link>
              </li>
            ))}
            {overdue > 0 && (
              <li className="text-red-700"><Link to="/fila" className="hover:underline">{overdue} item(ns) da fila de impressão com prazo vencido.</Link></li>
            )}
            {toSuggest > 0 && (
              <li className="text-amber-700"><Link to="/fila" className="hover:underline">{toSuggest} produto(s) precisando de reposição: veja as sugestões na fila.</Link></li>
            )}
            {unlinked > 0 && (
              <li className="text-amber-700"><Link to="/vendas" className="hover:underline">{unlinked} venda(s) do mês sem produto ligado: não dão baixa no estoque.</Link></li>
            )}
            {db.products.length === 0 && (
              <li><Link to="/config" className="text-brand-600 hover:underline">Comece por Configurações: ajuste impressora, filamentos e embalagens.</Link></li>
            )}
            {belowMin.length + negative.length + unlinked + lowFilament.length + overdue + toSuggest === 0 && db.products.length > 0 && <li className="text-slate-500">Tudo certo por aqui.</li>}
          </ul>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3">
        <Link to="/fila" className="card p-4 text-center text-sm font-medium text-brand-700 hover:bg-brand-50">Fila ({queueOpen.length})</Link>
        <Link to="/vendas" className="card p-4 text-center text-sm font-medium text-brand-700 hover:bg-brand-50">+ Venda</Link>
        <Link to="/financeiro" className="card p-4 text-center text-sm font-medium text-brand-700 hover:bg-brand-50">+ Despesa</Link>
      </div>
    </>
  );
}
