import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CollectionName, Db, Entry, Movement, Settings } from "./types";
import { defaultDb, DEFAULT_SETTINGS } from "./seed";

/**
 * Duas formas de guardar os dados com a mesma interface:
 * - Supabase (quando VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY estão configurados)
 * - Navegador (localStorage), para testar sem configurar nada
 */
export interface Backend {
  mode: "supabase" | "local";
  load(): Promise<Db>;
  saveSettings(s: Settings): Promise<void>;
  upsert<K extends CollectionName>(table: K, rows: Db[K]): Promise<void>;
  remove(table: CollectionName, id: string): Promise<void>;
  replaceAll(db: Db): Promise<void>;
}

export const COLLECTIONS: CollectionName[] = [
  "printers",
  "materials",
  "packagings",
  "products",
  "movements",
  "sales",
  "cards",
  "entries",
  "material_moves",
  "queue",
];

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

// ---------------------------------------------------------------------------

const LS_KEY = "estudio-js:db:v1";

class LocalBackend implements Backend {
  mode = "local" as const;
  private memory: string | null = null;
  private getRaw() {
    try {
      return localStorage.getItem(LS_KEY);
    } catch {
      return this.memory; // navegador sem armazenamento: dados só nesta aba
    }
  }
  private read(): Db {
    const raw = this.getRaw();
    if (!raw) return defaultDb();
    const parsed = JSON.parse(raw) as Partial<Db>;
    const base = defaultDb(true);
    const db = { ...base, ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } };
    // lançamentos de antes do parcelamento
    db.products = db.products.map((p) => ({ ...p, min_stock: p.min_stock ?? 0, channel: p.channel ?? "shopee", failure_rate_pct: p.failure_rate_pct ?? null }));
    db.movements = db.movements.map((m) => ({ material_id: null, grams: null, ...(m as Partial<Movement>) }) as Movement);
    db.entries = db.entries.map((e) => ({ payment_method: "", installment: 1, installments: 1, group_id: null, competence_date: null, card_id: null, ...(e as Partial<Entry>) }) as Entry);
    return db;
  }
  private write(db: Db) {
    const raw = JSON.stringify(db);
    this.memory = raw;
    try {
      localStorage.setItem(LS_KEY, raw);
    } catch {
      /* sem armazenamento: fica em memória */
    }
  }
  async load() {
    const db = this.read();
    this.write(db);
    return db;
  }
  async saveSettings(s: Settings) {
    const db = this.read();
    db.settings = s;
    this.write(db);
  }
  async upsert<K extends CollectionName>(table: K, rows: Db[K]) {
    const db = this.read();
    const list = [...db[table]] as { id: string }[];
    for (const row of rows as { id: string }[]) {
      const i = list.findIndex((x) => x.id === row.id);
      if (i >= 0) list[i] = row;
      else list.push(row);
    }
    (db[table] as unknown) = list;
    this.write(db);
  }
  async remove(table: CollectionName, id: string) {
    const db = this.read();
    (db[table] as unknown) = (db[table] as { id: string }[]).filter((x) => x.id !== id);
    this.write(db);
  }
  async replaceAll(db: Db) {
    this.write(db);
  }
}

// ---------------------------------------------------------------------------

class SupabaseBackend implements Backend {
  mode = "supabase" as const;
  private sb: SupabaseClient;
  constructor(sb: SupabaseClient) {
    this.sb = sb;
  }

  async load(): Promise<Db> {
    const [settingsRes, ...lists] = await Promise.all([
      this.sb.from("settings").select("*").eq("id", 1).maybeSingle(),
      ...COLLECTIONS.map((t) => this.sb.from(t).select("*").limit(100000)),
    ]);
    if (settingsRes.error) throw settingsRes.error;
    const db = { settings: { ...DEFAULT_SETTINGS, ...(settingsRes.data ?? {}) } } as Db;
    COLLECTIONS.forEach((t, i) => {
      const err = lists[i].error;
      // tabela nova cuja migração ainda não foi rodada: segue com a lista vazia
      if (err && (err.code === "PGRST205" || err.code === "42P01")) return void ((db[t] as unknown) = []);
      if (err) throw err;
      (db[t] as unknown) = lists[i].data ?? [];
    });
    if (!settingsRes.data) await this.saveSettings(db.settings);
    if (COLLECTIONS.every((t) => db[t].length === 0)) {
      // banco novo: começa com impressora, filamento, embalagem e um produto de exemplo
      const seed = defaultDb();
      for (const t of ["printers", "materials", "packagings", "products"] as const) {
        await this.upsert(t, seed[t]);
        (db[t] as unknown) = seed[t];
      }
    }
    return db;
  }
  async saveSettings(s: Settings) {
    const { error } = await this.sb.from("settings").upsert({ ...s, id: 1 });
    if (error) throw error;
  }
  async upsert<K extends CollectionName>(table: K, rows: Db[K]) {
    if (!rows.length) return;
    const { error } = await this.sb.from(table).upsert(rows as object[]);
    if (error) throw error;
  }
  async remove(table: CollectionName, id: string) {
    const { error } = await this.sb.from(table).delete().eq("id", id);
    if (error) throw error;
  }
  async replaceAll(db: Db) {
    // Apaga na ordem inversa das dependências e insere na ordem direta.
    for (const t of [...COLLECTIONS].reverse()) {
      const { error } = await this.sb.from(t).delete().not("id", "is", null);
      if (error) throw error;
    }
    await this.saveSettings(db.settings);
    for (const t of COLLECTIONS) await this.upsert(t, db[t]);
  }
}

export const backend: Backend = supabase ? new SupabaseBackend(supabase) : new LocalBackend();
