import { useSyncExternalStore, type AnchorHTMLAttributes } from "react";

const ouvintes = new Set<() => void>();
window.addEventListener("popstate", () => ouvintes.forEach((f) => f()));
window.addEventListener("hashchange", () => ouvintes.forEach((f) => f()));

export function ir(destino: string, substituir = false) {
  history[substituir ? "replaceState" : "pushState"](null, "", destino);
  ouvintes.forEach((f) => f());
  if (!destino.includes("#")) window.scrollTo(0, 0);
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => void ouvintes.delete(f); };
export const useLocal = () => useSyncExternalStore(assinar, () => location.pathname + location.hash);

export function Link({ href, onClick, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a href={href} {...p} onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      ir(href);
    }} />
  );
}
