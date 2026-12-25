import { lazy, Suspense, useEffect } from "react";
import { Avisos, ProvedorDiscreto } from "./lib/ui";
import { useLocal, ir } from "./lib/router";
import { hashInicial } from "./lib/supabase";
import Home from "./pages/Home";
import Acesso from "./pages/Acesso";

const Portal = lazy(() => import("./portal/Portal"));
const Painel = lazy(() => import("./panel/Painel"));

// Convite, nova senha e retorno do Google chegam no endereço: a tela de acesso trata.
const retorno = /(access_token|error_description|type=(invite|recovery))=?/.test(hashInicial);
export const estadoAcesso = { retorno };

export default function App() {
  const [caminho, ancora] = useLocal().split("#");
  const acesso = ancora === "acesso" || estadoAcesso.retorno;
  const area = caminho.startsWith("/portal") ? "portal" : caminho.startsWith("/painel") ? "painel" : "site";

  useEffect(() => { if (area === "site" && !["/", "/index.html"].includes(caminho)) ir("/", true); }, [area, caminho]);

  return (
    <Avisos>
      <ProvedorDiscreto>
        <Suspense fallback={<p className="p-8 text-muted">Carregando…</p>}>
          {acesso ? <Acesso /> : area === "portal" ? <Portal caminho={caminho} /> : area === "painel" ? <Painel caminho={caminho} /> : <Home ancora={ancora} />}
        </Suspense>
      </ProvedorDiscreto>
    </Avisos>
  );
}
