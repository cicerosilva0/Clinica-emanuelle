import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocal } from "../lib/router";
import { useDiscreto } from "../lib/ui";
import { SITE } from "../site";

export type Item = { href: string; label: string; icone: keyof typeof ICONES };
const ICONES = {
  agenda: "M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4",
  plano: "M5 4h14v16H5z M9 9h6 M9 13h6 M9 17h3",
  contrato: "M6 3h9l4 4v14H6z M14 3v5h5 M9 14l2 2 4-4",
  docs: "M4 5h6l2 2h8v12H4z",
  form: "M5 5h14v14H5z M8 9h8 M8 13h8",
  humor: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M8 14c2 2 6 2 8 0 M9 9h.01 M15 9h.01",
  grafico: "M4 19V5 M4 19h16 M7 15l4-4 3 2 5-6",
  cadeado: "M6 11h12v9H6z M9 11V8a3 3 0 0 1 6 0v3",
  pessoas: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20c0-4 3-6 6-6s6 2 6 6 M16 11a3 3 0 0 0 0-6 M17 14c3 0 4 3 4 6",
  dinheiro: "M3 7h18v10H3z M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  recibo: "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6",
  ajustes: "M4 7h10 M18 7h2 M4 17h4 M12 17h8 M16 5v4 M10 15v4",
  abas: "M4 8h16v11H4z M4 8V5h7v3",
};
const Icone = ({ n }: { n: keyof typeof ICONES }) => (
  <svg viewBox="0 0 24 24" className="size-[1.125rem] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONES[n]} /></svg>
);

export default function AppShell({ area, itens, atual, onSair, extra, children }: {
  area: string; itens: Item[]; atual: string; onSair: () => void; extra?: ReactNode; children: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const [recolhido, setRecolhido] = useState(() => { try { return localStorage.getItem("menu") === "1"; } catch { return false; } });
  const d = useDiscreto();
  const local = useLocal();
  useEffect(() => setMenu(false), [local]);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [menu]);
  function recolher() {
    setRecolhido((v) => { try { localStorage.setItem("menu", v ? "0" : "1"); } catch { /* opcional */ } return !v; });
  }

  const lista = (curto: boolean) => (
    <nav aria-label="Seções" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
      {itens.map((i) => (
        <Link key={i.href} href={i.href} title={curto ? i.label : undefined} aria-current={i.href === atual ? "page" : undefined}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${i.href === atual ? "bg-mist text-navy" : "text-muted hover:bg-mist/60 hover:text-navy"} ${curto ? "justify-center" : ""}`}>
          <Icone n={i.icone} /><span className={curto ? "sr-only" : ""}>{i.label}</span>
        </Link>
      ))}
    </nav>
  );
  const rodape = (curto: boolean) => (
    <div className="space-y-2 border-t border-line p-3">
      <button type="button" role="switch" aria-checked={d.on} onClick={d.alternar} title="Modo discreto: esconde nomes, textos e valores"
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${d.on ? "bg-navy text-white" : "text-muted hover:bg-mist"} ${curto ? "justify-center" : ""}`}>
        <Icone n="cadeado" /><span className={curto ? "sr-only" : ""}>Modo discreto {d.on ? "ligado" : ""}</span>
      </button>
      <button type="button" onClick={onSair} className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-muted hover:bg-mist">{curto ? "Sair" : "Sair da conta"}</button>
    </div>
  );
  const marca = (
    <Link href="/" className="block px-2">
      <span className="block font-serif text-lg font-semibold leading-tight text-navy">{SITE.nome}</span>
      <span className="eyebrow">{area}</span>
    </Link>
  );

  return (
    <div className="min-h-dvh md:flex">
      <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-white transition-[width] md:flex ${recolhido ? "w-[4.5rem]" : "w-60"}`}>
        <div className="flex items-center justify-between gap-1 p-3">
          {!recolhido && marca}
          <button type="button" onClick={recolher} aria-label={recolhido ? "Expandir menu" : "Recolher menu"} aria-expanded={!recolhido}
            className="mx-auto rounded-lg px-2 py-1 text-muted hover:bg-mist">{recolhido ? "»" : "«"}</button>
        </div>
        {lista(recolhido)}
        {rodape(recolhido)}
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-white/95 px-4 py-2.5 backdrop-blur md:hidden">
        <button type="button" className="btn-ghost !px-3 !py-1.5" onClick={() => setMenu(true)} aria-expanded={menu}>☰ Menu</button>
        <span className="truncate text-sm font-semibold text-navy">{itens.find((i) => i.href === atual)?.label ?? area}</span>
        <button type="button" className="btn-ghost !px-3 !py-1.5" onClick={d.alternar} aria-pressed={d.on} aria-label="Modo discreto"><Icone n="cadeado" /></button>
      </header>
      {menu && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fechar menu" className="fade-in absolute inset-0 bg-navy/40" onClick={() => setMenu(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white pt-3 [animation:slide-in_220ms_var(--ease-soft)]">
            <div className="px-3">{marca}</div>
            {lista(false)}
            {rodape(false)}
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-5xl space-y-5">{extra}{children}</div>
      </main>
    </div>
  );
}
