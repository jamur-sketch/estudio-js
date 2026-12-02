import { useState, type FormEvent } from "react";
import { supabase } from "../lib/backend";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signup, setSignup] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    const { error, data } = signup
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMsg(error.message);
    else if (signup && !data.session) setMsg("Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.");
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">JS</div>
          <div>
            <p className="font-bold text-slate-900">Estúdio JS</p>
            <p className="text-xs text-slate-500">{signup ? "Criar acesso" : "Entrar"}</p>
          </div>
        </div>
        <input className="input" type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <input className="input" type="password" placeholder="Senha" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete={signup ? "new-password" : "current-password"} />
        {msg && <p className="text-sm text-slate-600">{msg}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? "Aguarde…" : signup ? "Criar conta" : "Entrar"}</button>
        <button type="button" className="w-full text-center text-xs text-brand-600 hover:underline" onClick={() => setSignup(!signup)}>
          {signup ? "Já tenho conta" : "Primeiro acesso? Criar conta"}
        </button>
      </form>
    </div>
  );
}
