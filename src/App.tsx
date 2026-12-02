import { useEffect, useState } from "react";
import { HashRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/backend";
import { DataProvider, useData } from "./lib/data";
import Login from "./pages/Login";
import { DialogHost } from "./components/dialog";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Stock from "./pages/Stock";
import Sales from "./pages/Sales";
import Finance from "./pages/Finance";
import DrePage from "./pages/DrePage";
import SettingsPage from "./pages/SettingsPage";

const NAV = [
  { to: "/", label: "Painel", icon: "◧" },
  { to: "/produtos", label: "Produtos", icon: "◇" },
  { to: "/estoque", label: "Produção e estoque", short: "Estoque", icon: "▤" },
  { to: "/vendas", label: "Vendas", icon: "⇡" },
  { to: "/financeiro", label: "Despesas e receitas", short: "Lançam.", icon: "≡" },
  { to: "/dre", label: "DRE", icon: "∑" },
  { to: "/config", label: "Configurações", short: "Config.", icon: "⚙" },
];

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (supabase && session === undefined) return <div className="mt-24 text-center text-slate-500">Carregando…</div>;
  if (supabase && !session) return <Login />;

  return (
    <HashRouter>
      <DataProvider>
        <Shell email={session?.user.email} />
        <DialogHost />
      </DataProvider>
    </HashRouter>
  );
}

function Shell({ email }: { email?: string }) {
  const { mode } = useData();
  return (
    <div className="min-h-screen lg:pl-60">
      {/* menu lateral (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <Brand />
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50"
                }`
              }
            >
              <span className="w-4 text-center text-base leading-none">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-4 text-xs text-slate-500">
          {mode === "local" ? (
            <span>Dados salvos neste navegador</span>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{email}</span>
              <button className="text-brand-600 hover:underline" onClick={() => supabase?.auth.signOut()}>Sair</button>
            </div>
          )}
        </div>
      </aside>

      {/* topo (celular) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <Brand compact />
      </header>

      {mode === "local" && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-800">
          Modo local: os dados ficam só neste navegador. Faça backup em Configurações ou conecte o Supabase.
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:pb-10">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/produtos" element={<Products />} />
          <Route path="/estoque" element={<Stock />} />
          <Route path="/vendas" element={<Sales />} />
          <Route path="/financeiro" element={<Finance />} />
          <Route path="/dre" element={<DrePage />} />
          <Route path="/config" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>

      {/* navegação inferior (celular) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === "/"}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${isActive ? "text-brand-600" : "text-slate-500"}`
            }
          >
            <span className="text-lg leading-none">{n.icon}</span>
            {n.short ?? n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 ${compact ? "px-4 py-3" : "px-5 py-5"}`}>
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">JS</div>
      <div className="leading-tight">
        <p className="font-bold text-slate-900">Estúdio JS</p>
        <p className="text-[11px] text-slate-500">Impressão 3D · Gestão</p>
      </div>
    </div>
  );
}
