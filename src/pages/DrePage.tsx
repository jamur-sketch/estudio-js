import { useMemo, useState } from "react";
import { useData } from "../lib/data";
import { dre, monthsOfYear, type Dre } from "../lib/calc";
import { money, monthLabel, percent, thisMonth } from "../lib/format";
import { PageHeader } from "../components/ui";

type Line = { label: string; get: (d: Dre) => number; kind?: "total" | "result" | "sub" | "minus"; pctOf?: boolean };

export default function DrePage() {
  const { db } = useData();
  const current = Number(thisMonth().slice(0, 4));
  const years = useMemo(() => {
    const ys = new Set([current, ...db.sales.map((s) => Number(s.date.slice(0, 4))), ...db.entries.map((e) => Number(e.date.slice(0, 4)))]);
    return [...ys].filter(Boolean).sort().reverse();
  }, [db.sales, db.entries, current]);
  const [year, setYear] = useState(current);
  const [view, setView] = useState<"mes" | "ano">("mes");
  const [month, setMonth] = useState(thisMonth());

  const months = monthsOfYear(year);
  const data = months.map((m) => dre(m, db));
  const total = sumDre(data);
  const used = data.map((d, i) => (d.grossRevenue || d.totalExpenses || d.otherRevenue || d.cashOut ? i : -1)).filter((i) => i >= 0);

  const expenseKeys = [...new Set(data.flatMap((d) => d.expenses.filter((e) => e.amount).map((e) => e.key)))];
  const expenseLabel = (k: string) => data[0].expenses.find((e) => e.key === k)?.label ?? k;

  const single = dre(month, db);
  const showEquip = total.equipmentPayments > 0 || single.equipmentPayments > 0;
  const showWithdraw = total.withdrawals > 0 || single.withdrawals > 0;
  const lines: Line[] = [
    { label: "Receita bruta de vendas", get: (d) => d.grossRevenue, kind: "total" },
    { label: "Taxas do marketplace", get: (d) => -d.marketplaceFees, kind: "minus" },
    { label: "Fretes pagos", get: (d) => -d.shipping, kind: "minus" },
    ...(db.settings.tax_pct > 0 || total.taxes ? [{ label: "Impostos sobre vendas", get: (d: Dre) => -d.taxes, kind: "minus" as const }] : []),
    { label: "Receita líquida", get: (d) => d.netRevenue, kind: "total" },
    { label: "Custo das peças vendidas (CMV)", get: (d) => -d.cogs, kind: "minus" },
    { label: "Lucro bruto", get: (d) => d.grossProfit, kind: "total", pctOf: true },
    ...expenseKeys.map((k) => ({ label: expenseLabel(k), get: (d: Dre) => -(d.expenses.find((e) => e.key === k)?.amount ?? 0), kind: "minus" as const })),
    ...(total.otherRevenue ? [{ label: "Outras receitas", get: (d: Dre) => d.otherRevenue, kind: "sub" as const }] : []),
    { label: "Resultado do período", get: (d) => d.netResult, kind: "result", pctOf: true },
    ...(showEquip ? [{ label: "Parcelas de equipamento", get: (d: Dre) => -d.equipmentPayments, kind: "minus" as const }] : []),
    ...(showEquip && showWithdraw ? [{ label: "Sobra após parcelas", get: (d: Dre) => d.afterEquipment, kind: "total" as const }] : []),
    ...(showWithdraw ? [{ label: "Retiradas dos sócios", get: (d: Dre) => -d.withdrawals, kind: "minus" as const }] : []),
    ...(showEquip || showWithdraw ? [{ label: "Sobra do mês", get: (d: Dre) => d.leftover, kind: "result" as const }] : []),
  ];

  return (
    <>
      <PageHeader
        title="DRE"
        subtitle="Demonstração do resultado: quanto a empresa realmente ganhou"
        actions={
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
            {(["mes", "ano"] as const).map((v) => (
              <button key={v} className={`rounded-md px-3 py-1.5 font-medium ${view === v ? "bg-white shadow-sm" : "text-slate-500"}`} onClick={() => setView(v)}>
                {v === "mes" ? "Mês" : "Ano"}
              </button>
            ))}
          </div>
        }
      />

      {view === "mes" ? (
        <>
          <input type="month" className="input mb-4 w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
            <div className="card overflow-hidden">
              <table className="w-full">
                <tbody>
                  {lines.map((l) => <Row key={l.label} line={l} values={[l.get(single)]} revenue={[single.grossRevenue]} />)}
                </tbody>
              </table>
            </div>
            <div className="space-y-3">
              <div className="card p-4 text-sm">
                <p className="mb-2 font-semibold text-slate-700">Caixa do mês</p>
                <Kv k="Entrou (vendas líquidas + receitas)" v={money(single.cashIn)} />
                <Kv k="Saiu (todas as despesas)" v={money(single.cashOut)} />
                <Kv k="Saldo" v={money(single.cashIn - single.cashOut)} bold />
                <p className="mt-2 text-xs text-slate-400">
                  O caixa inclui compras de filamento, equipamentos e retiradas. O DRE não inclui: o filamento entra como custo quando a peça é vendida.
                </p>
              </div>
              <div className="card p-4 text-sm">
                <Kv k="Pedidos" v={String(single.orders)} />
                <Kv k="Peças vendidas" v={String(single.units)} />
                <Kv k="Ticket médio" v={money(single.orders ? single.grossRevenue / single.orders : NaN)} />
                <Kv k="Retiradas dos sócios" v={money(single.withdrawals)} />
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <select className="input mb-4 w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-slate-200 bg-slate-50/60">
                <tr>
                  <th className="th sticky left-0 bg-slate-50">Linha</th>
                  {used.map((i) => <th key={i} className="th num">{monthLabel(months[i])}</th>)}
                  <th className="th num">Total {year}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const cols = used.map((i) => data[i]);
                  return <Row key={l.label} line={l} values={[...cols.map(l.get), l.get(total)]} revenue={[...cols.map((d) => d.grossRevenue), total.grossRevenue]} sticky />;
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function Row({ line, values, revenue, sticky }: { line: Line; values: number[]; revenue: number[]; sticky?: boolean }) {
  const strong = line.kind === "total" || line.kind === "result";
  const bg = line.kind === "result" ? "bg-brand-50/60" : line.kind === "total" ? "bg-slate-50/70" : "bg-white";
  return (
    <tr className={`border-b border-slate-100 ${bg}`}>
      <td className={`px-4 py-2 text-sm ${strong ? "font-semibold text-slate-900" : "pl-8 text-slate-600"} ${sticky ? `sticky left-0 ${bg}` : ""}`}>
        {line.kind === "minus" && "(−) "}
        {line.label}
      </td>
      {values.map((v, i) => (
        <td key={i} className={`px-4 py-2 text-right text-sm tabular-nums ${strong ? "font-semibold" : ""} ${v < 0 && strong ? "text-red-600" : line.kind === "result" && v > 0 ? "text-emerald-700" : ""}`}>
          {v === 0 && !strong ? <span className="text-slate-300">—</span> : money(Math.abs(v) < 0.005 ? 0 : line.kind === "minus" ? Math.abs(v) : v)}
          {line.pctOf && revenue[i] > 0 && <span className="ml-1 text-xs font-normal text-slate-400">{percent((v / revenue[i]) * 100)}</span>}
        </td>
      ))}
    </tr>
  );
}

function Kv({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between py-0.5 ${bold ? "border-t border-slate-100 pt-1 font-semibold" : "text-slate-600"}`}>
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}

function sumDre(list: Dre[]): Dre {
  const base = { ...list[0], month: "total", expenses: list[0].expenses.map((e) => ({ ...e, amount: 0 })) };
  const numKeys = Object.keys(base).filter((k) => typeof (base as Record<string, unknown>)[k] === "number") as (keyof Dre)[];
  for (const k of numKeys) (base as Record<string, unknown>)[k] = 0;
  for (const d of list) {
    for (const k of numKeys) (base as unknown as Record<string, number>)[k] += d[k] as number;
    d.expenses.forEach((e, i) => (base.expenses[i].amount += e.amount));
  }
  return base;
}
