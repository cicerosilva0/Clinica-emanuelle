import { useState } from "react";
import { ir, Link } from "../lib/router";
import { q, sb } from "../lib/supabase";
import { Campo, Espera, Form, Modal, Opcoes, Selo, Titulo, useDados, useDiscreto, Vazio } from "../lib/ui";
import { quando, formato } from "../lib/util";
import { faixas, pacientes } from "./comum";

const rotulos: Record<string, [string, "ok" | "pend" | "neutro"]> = {
  assinado: ["Documentos em dia", "ok"], pendente: ["Pendentes", "pend"], aguardando_responsavel: ["Aguardando responsável", "pend"], sem_contrato: ["Sem contrato", "neutro"],
};
export default function Pacientes() {
  const d = useDiscreto();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [novo, setNovo] = useState(false);
  const r = useDados(async () => ({
    lista: await pacientes(),
    sit: Object.fromEntries((await q<any[]>(sb.rpc("document_status"))).map((x) => [x.patient_id, x.status])) as Record<string, string>,
    prox: (await q<any[]>(sb.from("appointments").select("*").eq("status", "agendada").gte("starts_at", new Date(Date.now() - 36e5).toISOString()).order("starts_at").limit(1)))[0],
  }), []);
  return (
    <Espera r={r}>{({ lista, sit, prox }) => {
      const vistos = lista.filter((p) => (p.codigo + " " + p.nome).toLowerCase().includes(busca.toLowerCase()) && (!filtro || (sit[p.id] ?? "sem_contrato") === filtro));
      const doProx = lista.find((p) => p.id === prox?.patient_id);
      return (
        <>
          <Titulo sobre="Painel" titulo="Pacientes"><button type="button" className="btn" onClick={() => setNovo(true)}>Novo paciente</button></Titulo>
          <div className="card !py-4"><p className="eyebrow">Próximo atendimento</p>
            {prox ? <p><b>{quando(prox.starts_at)}</b> · {doProx && <Link className="btn-link" href={`/painel/pacientes/${doProx.id}`}>{doProx.codigo} · {d.nome(doProx.nome)}</Link>} <Selo>{formato(prox.mode)}</Selo></p> : <p className="hint">Nenhuma sessão agendada.</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input type="search" aria-label="Buscar por código ou nome" placeholder="Buscar por código ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select aria-label="Filtrar por documentos" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="">Todos os documentos</option><Opcoes itens={Object.entries(rotulos).map(([k, v]) => [k, v[0]])} />
            </select>
          </div>
          {!vistos.length ? <Vazio>Nenhum paciente.</Vazio> : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
              {vistos.map((p) => {
                const s = rotulos[sit[p.id] ?? "sem_contrato"];
                return (
                  <li key={p.id}><Link href={`/painel/pacientes/${p.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-mist">
                    <span><b className="text-navy">{d.nome(p.nome)}</b> <span className="hint">· {p.codigo} · {faixas.find((f) => f[0] === p.faixa)?.[1]} · {p.situacao}</span></span>
                    <Selo tipo={s[1]}>{s[0]}</Selo>
                  </Link></li>
                );
              })}
            </ul>
          )}
          {novo && (
            <Modal titulo="Novo paciente" onClose={() => setNovo(false)}>
              <Form onSubmit={async (f) => {
                const id = await q<string>(sb.rpc("create_patient", { p_name: f.nome.trim(), p_age: f.faixa, p_birth: f.nascimento || null }));
                ir(`/painel/pacientes/${id}`);
              }}>
                <Campo label="Nome completo"><input name="nome" required maxLength={200} /></Campo>
                <Campo label="Faixa"><select name="faixa"><Opcoes itens={faixas} /></select></Campo>
                <Campo label="Nascimento"><input name="nascimento" type="date" /></Campo>
                <button className="btn">Cadastrar</button>
              </Form>
            </Modal>
          )}
        </>
      );
    }}</Espera>
  );
}
