import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { brl, mensagemErro } from "./util";

// ---------- Avisos ----------
type Aviso = { texto: string; erro?: boolean } | null;
const CtxAviso = createContext<(texto: string, erro?: boolean) => void>(() => {});
export const useAviso = () => useContext(CtxAviso);
export function Avisos({ children }: { children: ReactNode }) {
  const [a, setA] = useState<Aviso>(null);
  const t = useRef(0);
  const avisar = useCallback((texto: string, erro?: boolean) => {
    clearTimeout(t.current);
    setA(texto ? { texto, erro } : null);
    if (texto) t.current = window.setTimeout(() => setA(null), erro ? 9000 : 4500);
  }, []);
  return (
    <CtxAviso.Provider value={avisar}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
        {a && (
          <button type="button" onClick={() => setA(null)} className={`fade-in pointer-events-auto max-w-lg rounded-xl px-4 py-3 text-left text-sm text-white shadow-lg ${a.erro ? "bg-danger" : "bg-navy"}`}>
            {a.texto}
          </button>
        )}
      </div>
    </CtxAviso.Provider>
  );
}
/** Executa uma ação, avisando sucesso ou erro */
export function useAcao() {
  const avisar = useAviso();
  return useCallback(async (fn: () => Promise<unknown>, sucesso?: string) => {
    try { await fn(); if (sucesso) avisar(sucesso); return true; }
    catch (e) { avisar(mensagemErro(e), true); return false; }
  }, [avisar]);
}

// ---------- Carregamento ----------
export function useDados<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [estado, set] = useState<{ d?: T; erro?: string }>({});
  const [n, setN] = useState(0);
  const chave = useRef("");
  useEffect(() => {
    let vivo = true;
    const k = JSON.stringify(deps);
    if (chave.current !== k) { chave.current = k; set({}); }
    fn().then((d) => vivo && set({ d }), (e) => vivo && set({ erro: mensagemErro(e) }));
    return () => { vivo = false; };
  }, [...deps, n]);
  return { ...estado, recarregar: useCallback(() => setN((x) => x + 1), []) };
}
export function Espera<T>({ r, children }: { r: { d?: T; erro?: string; recarregar: () => void }; children: (d: T) => ReactNode }) {
  if (r.erro) return <div className="card"><p className="mb-3">{r.erro}</p><button type="button" className="btn-ghost" onClick={r.recarregar}>Tentar de novo</button></div>;
  if (r.d === undefined) return <div aria-busy="true" aria-label="Carregando" className="space-y-3"><div className="skeleton h-6 w-1/3" /><div className="skeleton h-32" /><div className="skeleton h-20" /></div>;
  return <div className="fade-in space-y-5">{children(r.d)}</div>;
}

// ---------- Formulários ----------
export function Form({ onSubmit, children, className = "space-y-4" }: {
  onSubmit: (d: Record<string, string>, f: HTMLFormElement, botao?: string) => Promise<unknown> | unknown; children: ReactNode; className?: string;
}) {
  const [ocupado, set] = useState(false);
  const acao = useAcao();
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    const f = e.currentTarget;
    const botao = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    set(true);
    await acao(async () => { await onSubmit(Object.fromEntries(new FormData(f)) as Record<string, string>, f, botao); });
    set(false);
  }
  return <form onSubmit={enviar} aria-busy={ocupado}><fieldset disabled={ocupado} className={`min-w-0 ${className}`}>{children}</fieldset></form>;
}
export function Campo({ label, dica, children, className = "" }: { label: string; dica?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {dica && <span className="hint mt-1 block">{dica}</span>}
    </label>
  );
}
export function Marcar({ children, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { children: ReactNode }) {
  return <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 shrink-0" {...p} /><span>{children}</span></label>;
}
export const Opcoes = ({ itens }: { itens: [string, string][] }) => <>{itens.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</>;

const cores = { ok: "bg-emerald-50 text-ok", pend: "bg-amber-50 text-warn", info: "bg-mist text-brand-dark", neutro: "bg-slate-100 text-muted" };
export const Selo = ({ tipo = "info", children }: { tipo?: keyof typeof cores; children: ReactNode }) =>
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cores[tipo]}`}>{children}</span>;
export const Vazio = ({ children }: { children: ReactNode }) => <div className="rounded-2xl border border-dashed border-line px-5 py-6 text-sm text-muted">{children}</div>;
export function Titulo({ sobre, titulo, children }: { sobre?: string; titulo: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>{sobre && <p className="eyebrow">{sobre}</p>}<h2>{titulo}</h2></div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onCancel={onClose}
      className="fade-in m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-line bg-white p-0 text-ink shadow-xl backdrop:bg-navy/40">
      <div className="max-h-[85vh] overflow-y-auto p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 id={id}>{titulo}</h3>
          <button type="button" className="btn-link" onClick={onClose}>Fechar</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export async function copiar(texto: string) { await navigator.clipboard.writeText(texto); }

// ---------- Modo discreto ----------
export const CtxDiscreto = createContext({ on: false, alternar: () => {} });
export function useDiscreto() {
  const { on, alternar } = useContext(CtxDiscreto);
  return {
    on, alternar,
    nome: (n: string) => (on ? (n || "").split(/\s+/).filter(Boolean).map((p) => p[0].toUpperCase() + ".").join("") || "—" : n),
    valor: (c: number) => (on ? "R$ •••" : brl(c)),
    texto: (t: string) => (on ? "••• oculto" : t),
  };
}
/** Esconde blocos inteiros (formulários clínicos, contratos) no modo discreto */
export function Sensivel({ children }: { children: ReactNode }) {
  const { on, alternar } = useContext(CtxDiscreto);
  if (!on) return <>{children}</>;
  return <Vazio>Conteúdo oculto pelo modo discreto. <button type="button" className="btn-link" onClick={alternar}>Mostrar</button></Vazio>;
}
export function ProvedorDiscreto({ children }: { children: ReactNode }) {
  const [on, set] = useState(() => { try { return sessionStorage.getItem("discreto") === "1"; } catch { return false; } });
  const alternar = () => set((v) => { try { sessionStorage.setItem("discreto", v ? "0" : "1"); } catch { /* sem armazenamento */ } return !v; });
  return <CtxDiscreto.Provider value={{ on, alternar }}>{children}</CtxDiscreto.Provider>;
}
