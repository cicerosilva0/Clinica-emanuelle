import { useEffect } from "react";
import AppShell, { type Item } from "../components/AppShell";
import { ir } from "../lib/router";
import { sair, useGuarda } from "../lib/sessao";
import { q, sb } from "../lib/supabase";
import { useDados } from "../lib/ui";
import Pacientes from "./Pacientes";
import Paciente from "./Paciente";
import Agenda from "./Agenda";
import { Fechamento, Recibos } from "./Financeiro";
import { PlanosPerfil, DocumentosTermos, Abas, Modulo, type Modulos } from "./Ajustes";

export default function Painel({ caminho }: { caminho: string }) {
  const { usuario, erro } = useGuarda("psicologa", 10);
  const [, , tela = "", id, sub] = caminho.split("/");
  const r = useDados(async () => {
    if (!usuario) return new Promise<Modulos>(() => {});
    return (await q<{ modules: Modulos }>(sb.from("practice_settings").select("modules").single())).modules;
  }, [usuario?.id]);
  const modulos = (r.d ?? []).filter((m) => m.enabled);
  const fixos: Item[] = [
    { href: "/painel/pacientes", label: "Pacientes", icone: "pessoas" },
    { href: "/painel/agenda", label: "Agenda", icone: "agenda" },
    { href: "/painel/fechamento", label: "Fechamento do mês", icone: "dinheiro" },
    { href: "/painel/recibos", label: "Recibos · Receita Saúde", icone: "recibo" },
    { href: "/painel/planos", label: "Planos e perfil", icone: "ajustes" },
    { href: "/painel/documentos", label: "Documentos e termos", icone: "docs" },
    ...modulos.map((m): Item => ({ href: `/painel/m-${m.id}`, label: m.label, icone: "form" })),
    { href: "/painel/abas", label: "Abas sob medida", icone: "abas" },
  ];
  const valida = ["pacientes", "agenda", "fechamento", "recibos", "planos", "documentos", "abas"].includes(tela) || tela.startsWith("m-");
  useEffect(() => { if (usuario && !valida) ir("/painel/pacientes", true); }, [usuario, valida]);

  if (erro) return <p className="p-8">Não foi possível abrir o painel. Recarregue a página.</p>;
  return (
    <AppShell area="Painel" itens={fixos} atual={`/painel/${tela}`} onSair={() => sair()}
      extra={r.erro && <p className="alert">{r.erro}</p>}>
      {!usuario ? <div className="skeleton h-40" /> :
        tela === "pacientes" ? (id ? <Paciente key={id} id={id} aba={sub || "ficha"} /> : <Pacientes />) :
        tela === "agenda" ? <Agenda /> : tela === "fechamento" ? <Fechamento /> : tela === "recibos" ? <Recibos /> :
        tela === "planos" ? <PlanosPerfil /> : tela === "documentos" ? <DocumentosTermos /> :
        tela === "abas" ? <Abas onMudou={r.recarregar} /> :
        tela.startsWith("m-") ? <Modulo key={tela} id={tela.slice(2)} label={r.d?.find((m) => m.id === tela.slice(2))?.label ?? "Aba"} /> : null}
    </AppShell>
  );
}
