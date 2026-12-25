import type { ReactNode } from "react";
import { Selo, useDiscreto } from "../lib/ui";

export type Plano = {
  id: string; name: string; modality: "in_person" | "online" | "package" | "recurring"; price_cents: number;
  billing_cycle: "per_session" | "monthly" | "evaluation"; sessions_per_cycle: number | null; duration_minutes: number; is_active: boolean; sort_order: number;
};
export const modalidades = { in_person: "Presencial", online: "Online", package: "Pacote", recurring: "Recorrente" };
const ciclos = { per_session: "por sessão", monthly: "por mês", evaluation: "avaliação" };

/** Cartões de plano. Com onEscolher, o cartão inteiro é clicável. */
export function GradePlanos({ planos, atual, onEscolher, extra }: { planos: Plano[]; atual?: string | null; onEscolher?: (p: Plano) => void; extra?: (p: Plano) => ReactNode }) {
  const d = useDiscreto();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {planos.map((p) => {
        const sel = p.id === atual;
        const corpo = (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="eyebrow">{modalidades[p.modality]}{!p.is_active && " · desativado"}</span>
              {sel && <Selo tipo="ok">Seu plano</Selo>}
            </span>
            <span className="mt-2 block font-serif text-xl font-semibold leading-tight text-navy">{p.name}</span>
            <span className="mt-3 block text-2xl font-semibold text-navy">{d.valor(p.price_cents)}</span>
            <span className="hint block">{ciclos[p.billing_cycle]}{p.sessions_per_cycle ? ` · ${p.sessions_per_cycle} sessões` : ""} · {p.duration_minutes} min</span>
          </>
        );
        const classe = `block w-full rounded-2xl border bg-white p-5 text-left ${sel ? "border-brand ring-2 ring-brand/30" : "border-line"} ${p.is_active ? "" : "opacity-60"}`;
        return onEscolher ? (
          <button key={p.id} type="button" aria-pressed={sel} onClick={() => onEscolher(p)} className={`${classe} hover:-translate-y-0.5 hover:border-brand hover:shadow-md`}>
            {corpo}<span className="mt-3 block text-sm font-semibold text-brand">{sel ? "Selecionado" : "Escolher este plano →"}</span>
          </button>
        ) : <div key={p.id} className={classe}>{corpo}{extra?.(p)}</div>;
      })}
    </div>
  );
}
