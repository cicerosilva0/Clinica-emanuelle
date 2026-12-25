import { useState } from "react";
import { Assinatura, Folha, seloContrato, type Contrato } from "../components/Contrato";
import { GradePlanos, type Plano } from "../components/Planos";
import { Link, ir } from "../lib/router";
import { q, sb } from "../lib/supabase";
import { Campo, Espera, Form, Marcar, Modal, Selo, Sensivel, Titulo, useAcao, useDados, Vazio } from "../lib/ui";
import { cpfMascara, data, dataHora } from "../lib/util";
import type { Pessoa } from "./Portal";

const contratos = (p: string) => q<Contrato[]>(sb.from("contracts").select("*").eq("patient_id", p).order("version", { ascending: false }));

export function TelaPlano({ p }: { p: Pessoa }) {
  const [escolha, set] = useState<Plano | null>(null);
  const r = useDados(async () => ({
    servicos: (await q<Plano[]>(sb.from("service_plans").select("*").order("sort_order"))).filter((s) => s.is_active),
    contratos: p.assina ? await contratos(p.id) : [],
    ficha: await q<{ plan_id: string | null } | null>(sb.from("patient_identity").select("plan_id").eq("patient_id", p.id).maybeSingle()),
    planos: await q<any[]>(sb.from("follow_up_plans").select("*").eq("patient_id", p.id).eq("published", true).order("updated_at", { ascending: false })),
    ciencias: await q<any[]>(sb.from("plan_acknowledgements").select("plan_id,version,acked_at").eq("patient_id", p.id)),
  }), [p.id]);
  const acao = useAcao();
  const freq: Record<string, string> = { semanal: "Semanal", quinzenal: "Quinzenal", mensal: "Mensal", a_combinar: "A combinar" };
  const modo: Record<string, string> = { online: "Online", presencial: "Presencial", hibrido: "Online e presencial" };

  return (
    <Espera r={r}>{(d) => {
      const assinado = d.contratos.some((c) => c.status === "signed" && !c.superseded_at);
      const pode = p.assina && !assinado;
      return (
        <>
          <Titulo sobre="Plano" titulo="Planos e valores" />
          <p className="hint">{pode ? "Clique em um plano para escolher. O contrato é preparado em seguida para você ler e assinar."
            : assinado ? "Há um contrato assinado. Para trocar de plano, fale com a psicóloga."
              : p.faixa === "adulto" ? "A escolha do plano é feita pelo próprio paciente." : "A escolha do plano é feita pelo responsável."}</p>
          <GradePlanos planos={d.servicos} atual={d.ficha?.plan_id} onEscolher={pode ? set : undefined} />
          {escolha && (
            <Modal titulo="Confirmar escolha" onClose={() => set(null)}>
              <Form onSubmit={async (f) => {
                await q(sb.rpc("choose_plan", { p_patient: p.id, p_plan: escolha.id, p_format: f.formato ?? null }));
                set(null); ir("/portal/contrato");
              }}>
                <p><b>{escolha.name}</b></p>
                {(escolha.modality === "package" || escolha.modality === "recurring") && (
                  <Campo label="Formato dos atendimentos"><select name="formato"><option value="presencial">Presencial</option><option value="online">Online</option><option value="hibrido">Presencial e online</option></select></Campo>
                )}
                <p className="hint">Nada é cobrado aqui. A escolha só vale depois do contrato assinado.</p>
                <button className="btn">Gerar meu contrato</button>
              </Form>
            </Modal>
          )}

          <Titulo titulo="Plano de acompanhamento" />
          {!d.planos.length && <Vazio>Nenhum plano de acompanhamento publicado até agora.</Vazio>}
          <Sensivel>{d.planos.map((x) => {
            const visto = d.ciencias.find((c) => c.plan_id === x.id && c.version === x.version);
            return (
              <div key={x.id} className="card space-y-3">
                <p><Selo tipo={x.status === "ativo" ? "ok" : "neutro"}>{x.status}</Selo> <span className="hint">Atualizado em {data(x.updated_at)}</span></p>
                <dl className="space-y-2">{[["Objetivo geral", x.goal], ["Frequência", freq[x.frequency]], ["Modalidade", modo[x.mode]], ["Marcos e revisões", x.milestones], ["Próxima revisão", x.next_review && data(x.next_review)], ["Orientações", x.guidance]]
                  .filter((l) => l[1]).map(([a, b]) => <div key={a}><dt className="label">{a}</dt><dd className="whitespace-pre-wrap">{b}</dd></div>)}</dl>
                {visto ? <Selo tipo="ok">Ciência registrada em {dataHora(visto.acked_at)}</Selo>
                  : x.status !== "concluido" && <button type="button" className="btn-ghost" onClick={async () => { if (await acao(() => q(sb.rpc("ack_plan", { p_plan: x.id, p_version: x.version })), "Ciência registrada.")) r.recarregar(); }}>Confirmo que li este plano</button>}
              </div>
            );
          })}</Sensivel>
        </>
      );
    }}</Espera>
  );
}

const DA_PROFISSIONAL = /profissional|atendimento/;

/** Campos que quem assina pode completar; só o que está vazio na ficha é gravado. */
function Completar({ p, faltas, onPronto }: { p: Pessoa; faltas: string[]; onPronto: () => void }) {
  const menor = p.faixa !== "adulto";
  const tem = (t: string) => faltas.some((f) => f.includes(t));
  const mask = (e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = cpfMascara(e.currentTarget.value); };
  const minhas = faltas.filter((f) => !DA_PROFISSIONAL.test(f));
  return (
    <div className="alert space-y-3">
      <p><b>Para liberar o contrato para assinatura, falta:</b></p>
      <ul className="space-y-1">{faltas.map((f) => <li key={f}>☐ {f}{DA_PROFISSIONAL.test(f) && !f.includes("paciente") ? " (pendência da psicóloga)" : ""}</li>)}</ul>
      {!!minhas.length && (
        <Form onSubmit={async (d) => {
          await q(sb.rpc("complete_contract_data", { p_patient: p.id, p_data: d })); onPronto();
        }} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {!menor && tem("CPF válido do paciente") && <Campo label="Seu CPF"><input name="cpf" inputMode="numeric" onInput={mask} /></Campo>}
            {!menor && <Campo label="RG (opcional)"><input name="rg" maxLength={30} /></Campo>}
            {tem("data de nascimento") && <Campo label={menor ? "Nascimento de quem é atendido" : "Data de nascimento"}><input name="birth_date" type="date" /></Campo>}
            {tem("endereço do paciente") && <Campo label="Endereço completo" className="sm:col-span-2"><input name="address" maxLength={300} autoComplete="street-address" /></Campo>}
            {menor && tem("nome do responsável") && <Campo label="Seu nome completo (responsável)"><input name="guardian_name" maxLength={200} /></Campo>}
            {menor && tem("CPF válido do responsável") && <Campo label="Seu CPF (responsável)"><input name="guardian_cpf" inputMode="numeric" onInput={mask} /></Campo>}
          </div>
          <Marcar required>Confirmo que os dados informados são verdadeiros.</Marcar>
          <button className="btn">Salvar dados</button>
        </Form>
      )}
      <p className="hint">Você pode continuar navegando e voltar depois.</p>
    </div>
  );
}

export function TelaContrato({ p }: { p: Pessoa }) {
  const r = useDados(async () => {
    if (!p.assina) return null;
    let pend = null;
    let lista = await contratos(p.id);
    if (lista.some((c) => c.status === "draft")) {
      pend = await q<{ faltas: string[] } | null>(sb.rpc("refresh_contract", { p_patient: p.id }));
      lista = await contratos(p.id);
    }
    return { lista, faltas: pend?.faltas ?? [] };
  }, [p.id]);
  return (
    <Espera r={r}>{(d) => {
      if (!d) return <Vazio>{p.faixa === "adulto" ? "O contrato é visto e assinado pelo próprio paciente." : "O contrato é visto e assinado pelo responsável."}</Vazio>;
      const rascunho = d.lista.find((c) => c.status === "draft");
      const vigente = d.lista.find((c) => !c.superseded_at && c.status !== "draft");
      const antigos = d.lista.filter((c) => c !== vigente && c.signed_at);
      return (
        <>
          <Titulo sobre="Contrato" titulo="Contrato de atendimento" />
          {!rascunho && !vigente && <Vazio>Nenhum contrato ainda. <Link className="btn-link" href="/portal/plano">Escolher um plano</Link></Vazio>}
          {rascunho && d.faltas.length > 0 && <Completar p={p} faltas={d.faltas} onPronto={r.recarregar} />}
          <Sensivel>
            {rascunho && <><p>Versão {rascunho.version} {seloContrato("draft")}</p><Folha c={rascunho} /></>}
            {vigente && !(rascunho && vigente.status !== "signed") && (
              <>
                <p>Versão {vigente.version} {seloContrato(vigente.status)}</p>
                <Folha c={vigente} />
                {vigente.status === "pending_signature" && <Assinatura c={vigente} onAssinado={r.recarregar} />}
              </>
            )}
            {!!antigos.length && (
              <div className="card space-y-3"><h3>Versões anteriores</h3>
                {antigos.map((c) => <details key={c.id}><summary>Versão {c.version} · assinada em {dataHora(c.signed_at!)}{c.status === "voided" ? " · invalidada" : ""}</summary><div className="mt-3"><Folha c={c} /></div></details>)}
              </div>
            )}
          </Sensivel>
        </>
      );
    }}</Espera>
  );
}
