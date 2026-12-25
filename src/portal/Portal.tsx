import { useEffect, useState } from "react";
import AppShell, { type Item } from "../components/AppShell";
import { sair, useGuarda } from "../lib/sessao";
import { ir } from "../lib/router";
import { q, sb } from "../lib/supabase";
import { Espera, useDados, Vazio } from "../lib/ui";
import { um } from "../lib/util";
import { Sessoes, Documentos, Anamnese, ComoEstou, Evolucao, Privacidade } from "./Telas";
import { TelaPlano, TelaContrato } from "./PlanoContrato";

export type Pessoa = { id: string; nome: string; relacao: "titular" | "responsavel"; faixa: string; assina: boolean };

const ITENS: Item[] = [
  { href: "/portal/sessoes", label: "Sessões", icone: "agenda" },
  { href: "/portal/plano", label: "Plano", icone: "plano" },
  { href: "/portal/contrato", label: "Contrato", icone: "contrato" },
  { href: "/portal/documentos", label: "Documentos", icone: "docs" },
  { href: "/portal/anamnese", label: "Anamnese", icone: "form" },
  { href: "/portal/como-estou", label: "Como estou", icone: "humor" },
  { href: "/portal/evolucao", label: "Minha evolução", icone: "grafico" },
  { href: "/portal/privacidade", label: "Privacidade", icone: "cadeado" },
];
const TELAS: Record<string, (p: { p: Pessoa }) => React.ReactNode> = {
  sessoes: Sessoes, plano: TelaPlano, contrato: TelaContrato, documentos: Documentos, anamnese: Anamnese, "como-estou": ComoEstou, evolucao: Evolucao, privacidade: Privacidade,
};

export default function Portal({ caminho }: { caminho: string }) {
  const { usuario, erro } = useGuarda("portal", 15);
  const chave = caminho.split("/")[2] || "";
  useEffect(() => { if (usuario && !TELAS[chave]) ir("/portal/sessoes", true); }, [usuario, chave]);
  const [sel, setSel] = useState("");
  const r = useDados(async () => {
    if (!usuario) return new Promise<Pessoa[]>(() => {});
    const v = await q<any[]>(sb.from("patient_access").select("relation, patients(id, code, age_group, patient_identity(full_name))").eq("user_id", usuario.id));
    return v.filter((x) => x.patients).map((x): Pessoa => ({
      id: x.patients.id, relacao: x.relation, faixa: x.patients.age_group,
      nome: (um<any>(x.patients.patient_identity))?.full_name || x.patients.code,
      assina: x.relation === (x.patients.age_group === "adulto" ? "titular" : "responsavel"),
    }));
  }, [usuario?.id]);

  if (erro) return <p className="p-8">Não foi possível abrir o portal. Recarregue a página.</p>;
  const pessoas = r.d ?? [];
  const p = pessoas.find((x) => x.id === sel) ?? pessoas[0];
  const Tela = TELAS[chave];

  return (
    <AppShell area="Portal" itens={ITENS} atual={`/portal/${chave}`} onSair={() => sair()}
      extra={pessoas.length > 1 ? (
        <label className="block max-w-xs"><span className="label">Pessoa atendida</span>
          <select value={p?.id} onChange={(e) => setSel(e.target.value)}>{pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        </label>
      ) : p && <p className="hint">Atendimento de {p.nome}</p>}>
      <Espera r={r}>{() => (p && Tela ? <Tela key={p.id + chave} p={p} /> : <Vazio>Nenhum atendimento vinculado.</Vazio>)}</Espera>
    </AppShell>
  );
}
