import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { backend } from "./backend";
import { notify } from "../components/dialog";
import type { CollectionName, Db, Settings } from "./types";

interface DataApi {
  db: Db;
  mode: "supabase" | "local";
  save<K extends CollectionName>(table: K, rows: Db[K][number] | Db[K]): Promise<void>;
  remove(table: CollectionName, id: string): Promise<void>;
  saveSettings(s: Settings): Promise<void>;
  replaceAll(db: Db): Promise<void>;
  reload(): Promise<void>;
}

const Ctx = createContext<DataApi | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setDb(await backend.load());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const guard = useCallback(
    async (fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (e) {
        notify(`Não foi possível salvar: ${errorMessage(e)}`);
        await reload();
        throw e;
      }
    },
    [reload],
  );

  if (error) {
    return (
      <div className="mx-auto mt-20 max-w-md card p-6 text-center">
        <p className="font-semibold text-red-600">Erro ao carregar os dados</p>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <button className="btn-primary mt-4" onClick={reload}>Tentar de novo</button>
      </div>
    );
  }
  if (!db) return <div className="mt-24 text-center text-slate-500">Carregando…</div>;

  const api: DataApi = {
    db,
    mode: backend.mode,
    reload,
    save: (table, rowOrRows) =>
      guard(async () => {
        const rows = (Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]) as { id: string }[];
        // atualiza a tela na hora e grava em seguida
        setDb((cur) => {
          if (!cur) return cur;
          const list = [...(cur[table] as { id: string }[])];
          for (const r of rows) {
            const i = list.findIndex((x) => x.id === r.id);
            if (i >= 0) list[i] = r;
            else list.push(r);
          }
          return { ...cur, [table]: list };
        });
        await backend.upsert(table, rows as Db[typeof table]);
      }),
    remove: (table, id) =>
      guard(async () => {
        setDb((cur) => (cur ? { ...cur, [table]: (cur[table] as { id: string }[]).filter((x) => x.id !== id) } : cur));
        await backend.remove(table, id);
      }),
    saveSettings: (s) =>
      guard(async () => {
        setDb((cur) => (cur ? { ...cur, settings: s } : cur));
        await backend.saveSettings(s);
      }),
    replaceAll: (next) =>
      guard(async () => {
        await backend.replaceAll(next);
        await reload();
      }),
  };

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData fora do DataProvider");
  return v;
}

function errorMessage(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}
