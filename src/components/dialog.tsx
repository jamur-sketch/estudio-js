import { useEffect, useState } from "react";

// Avisos e confirmações próprios (os nativos do navegador são feios no celular
// e bloqueados em alguns ambientes).

type Pending = { message: string; confirm: boolean; resolve: (ok: boolean) => void };

let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function open(message: string, confirm: boolean) {
  return new Promise<boolean>((resolve) => {
    current?.resolve(false);
    current = { message, confirm, resolve };
    emit();
  });
}

export const notify = (message: string) => void open(message, false);
export const ask = (message: string) => open(message, true);
export const confirmDelete = (what: string) => ask(`Apagar ${what}? Isso não pode ser desfeito.`);

export function DialogHost() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  if (!current) return null;
  const d = current;
  const close = (ok: boolean) => {
    current = null;
    emit();
    d.resolve(ok);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onMouseDown={() => close(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && close(false)}
      >
        <p className="text-sm text-slate-700">{d.message}</p>
        <div className="mt-5 flex justify-end gap-2">
          {d.confirm && <button className="btn-ghost" onClick={() => close(false)}>Cancelar</button>}
          <button className={d.confirm ? "btn bg-red-600 font-semibold text-black hover:bg-red-700" : "btn-primary"} onClick={() => close(true)} autoFocus>
            {d.confirm ? "Confirmar" : "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
