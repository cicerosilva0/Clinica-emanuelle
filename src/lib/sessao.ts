import { useEffect, useState } from "react";
import { q, sb } from "./supabase";
import { ir } from "./router";

export async function sair(motivo = "") {
  await sb.auth.signOut({ scope: "local" });
  if (motivo) sessionStorage.setItem("acesso_motivo", motivo);
  ir("/#acesso", true);
}

/** Protege uma área: quem decide o destino é o banco (my_route) e o RLS protege os dados. */
export function useGuarda(area: "portal" | "psicologa", minutos: number) {
  const [usuario, set] = useState<{ id: string; email: string } | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const { session } = await q<{ session: any }>(sb.auth.getSession());
        if (!session) return ir("/#acesso", true);
        const rota = await q<string>(sb.rpc("my_route"));
        if (!vivo) return;
        if (rota !== area) return ir(rota === "psicologa" ? "/painel/" : rota === "portal" ? "/portal/" : "/#acesso", true);
        set({ id: session.user.id, email: session.user.email });
      } catch { if (vivo) setErro(true); }
    })();
    return () => { vivo = false; };
  }, [area]);
  // Encerra por inatividade (computadores compartilhados)
  useEffect(() => {
    if (!usuario) return;
    let t = 0;
    const renovar = () => { clearTimeout(t); t = window.setTimeout(() => sair("Sessão encerrada por inatividade."), minutos * 60000); };
    const ev = ["click", "keydown", "touchstart"];
    ev.forEach((e) => addEventListener(e, renovar));
    renovar();
    return () => { clearTimeout(t); ev.forEach((e) => removeEventListener(e, renovar)); };
  }, [usuario, minutos]);
  return { usuario, erro };
}
