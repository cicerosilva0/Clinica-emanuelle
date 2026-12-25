import { useState } from "react";
import { Folha, seloContrato, type Contrato } from "../components/Contrato";
import { GradePlanos, type Plano } from "../components/Planos";
import { Link } from "../lib/router";
import { q, sb } from "../lib/supabase";
import { Campo, Espera, Form, Marcar, Modal, Opcoes, Selo, Sensivel, Titulo, useAcao, useAviso, useDados, useDiscreto, Vazio } from "../lib/ui";
import { centavos, cpfMascara, cpfValido, data, dataHora, formato, hoje, quando, reais, situacaoSessao } from "../lib/util";
import { faixas, pacientes, type Paciente as P } from "./comum";

const ABAS: [string, string][] = [["ficha", "Ficha"], ["acessos", "Acessos"], ["contrato", "Plano e contrato"], ["sessoes", "Registro de sessão"],
  ["acompanhamento", "Acompanhamento"], ["respostas", "Anamnese e check-ins"], ["privado", "Anotação só minha"], ["publicar", "Publicar"], ["pedidos", "Pedidos LGPD"]];
type T = { p: P; onRetomar?: () => void };
const de = <X = any,>(tabela: string, p: string, ordem: string, colunas = "*") => q<X[]>(sb.from(tabela).select(colunas).eq("patient_id", p).order(ordem, { ascending: false }));
const vinculos = (p: string) => q<any[]>(sb.rpc("list_access", { p_patient: p }));
const quem = (v: any[], id: string) => { const x = v.find((a) => a.user_id === id); return x ? `${x.relation} (${x.email})` : "usuário"; };
const publico = (faixa: string): [string, string][] => faixa === "crianca" ? [["responsavel", "Responsável"]] : [["titular", "Somente o titular"], ["responsavel", "Somente o responsável"], ["ambos", "Titular e responsável"]];

export default function Paciente({ id, aba }: { id: string; aba: string }) {
  const d = useDiscreto();
  const r = useDados(async () => ({
    p: (await pacientes()).find((x) => x.id === id),
    retomar: (await q<any[]>(sb.from("clinical_records").select("session_date,next_focus").eq("patient_id", id).not("next_focus", "is", null).order("session_date", { ascending: false }).order("created_at", { ascending: false }).limit(1)))[0],
  }), [id, aba]);
  const Tela = ({ ficha: Ficha, acessos: Acessos, contrato: Contratos, sessoes: Registro, acompanhamento: Acompanhamento, respostas: Respostas, privado: Privado, publicar: Publicar, pedidos: Pedidos } as Record<string, (p: T) => React.ReactNode>)[aba] ?? Ficha;
  return (
    <Espera r={r}>{({ p, retomar }) => !p ? <Vazio>Paciente não encontrado.</Vazio> : (
      <>
        <Titulo sobre={`${p.codigo} · ${faixas.find((f) => f[0] === p.faixa)?.[1]} · ${p.situacao}`} titulo={d.nome(p.nome)}>
          <Link className="btn-ghost" href="/painel/pacientes">← Pacientes</Link>
        </Titulo>
        {retomar && (
          <div className="rounded-2xl border-2 border-clay/40 bg-amber-50 px-5 py-4">
            <p className="eyebrow !text-clay">Para retomar · sessão de {data(retomar.session_date)}</p>
            <p className="whitespace-pre-wrap">{d.texto(retomar.next_focus)}</p>
          </div>
        )}
        <nav aria-label="Seções do paciente" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {ABAS.map(([k, t]) => <Link key={k} href={`/painel/pacientes/${id}/${k}`} aria-current={k === aba ? "page" : undefined}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold ${k === aba ? "bg-navy text-white" : "text-muted hover:bg-mist"}`}>{t}</Link>)}
        </nav>
        <Tela key={aba} p={p} onRetomar={r.recarregar} />
      </>
    )}</Espera>
  );
}

function Ficha({ p }: T) {
  const aviso = useAviso();
  const r = useDados(() => q<any>(sb.from("patient_identity").select("*").eq("patient_id", p.id).single()), [p.id]);
  const campos: [string, string, string?][] = [["full_name", "Nome completo"], ["birth_date", "Nascimento", "date"], ["phone", "Telefone"], ["email", "E-mail de contato"],
    ["cpf", "CPF do paciente"], ["rg", "RG (opcional)"], ["address", "Endereço completo"], ["guardian_name", "Responsável legal (menor de idade)"], ["guardian_cpf", "CPF do responsável"],
    ["support_contact", "Contato de apoio"], ["local_health_service", "Serviço de saúde da cidade"]];
  return (
    <Espera r={r}>{(i) => (
      <Sensivel>
        <div className="card">
          <Form onSubmit={async (f) => {
            const o: Record<string, string | null> = {};
            campos.forEach(([k]) => { o[k] = f[k].trim() || null; });
            for (const k of ["cpf", "guardian_cpf"]) if (o[k] && !cpfValido(o[k]!)) throw { code: "P0001", message: "CPF inválido no campo do " + (k === "cpf" ? "paciente." : "responsável.") };
            await q(sb.from("patient_identity").update({ ...o, updated_at: new Date().toISOString() }).eq("patient_id", p.id).select("patient_id").single());
            aviso("Ficha salva."); r.recarregar();
          }}>
            <div className="grid gap-4 sm:grid-cols-2">
              {campos.map(([k, t, tipo]) => <Campo key={k} label={t} className={k === "address" ? "sm:col-span-2" : ""}>
                <input name={k} type={tipo ?? "text"} required={k === "full_name"} defaultValue={k.endsWith("cpf") ? cpfMascara(i[k] ?? "") : i[k] ?? ""}
                  onInput={k.endsWith("cpf") ? (e) => { e.currentTarget.value = cpfMascara(e.currentTarget.value); } : undefined} />
              </Campo>)}
            </div>
            <button className="btn">Salvar ficha</button>
          </Form>
        </div>
        <div className="card max-w-md">
          <Form onSubmit={async (f) => { await q(sb.from("patients").update({ status: f.s }).eq("id", p.id).select("id").single()); aviso("Situação atualizada."); }}>
            <Campo label="Situação do atendimento"><select name="s" defaultValue={p.situacao}><option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option></select></Campo>
            <button className="btn-ghost">Atualizar</button>
          </Form>
        </div>
      </Sensivel>
    )}</Espera>
  );
}

function Acessos({ p }: T) {
  const acao = useAcao();
  const d = useDiscreto();
  const [email, setEmail] = useState("");
  const r = useDados(async () => ({ v: await vinculos(p.id), a: await de("consents", p.id, "accepted_at", "user_id,accepted_at,revoked_at,consent_versions(title,version)"), soltas: await q<any[]>(sb.rpc("list_unlinked_accounts")) }), [p.id]);
  return (
    <Espera r={r}>{({ v, a, soltas }) => (
      <Sensivel>
        <div className="card"><h3 className="mb-2">Quem acessa o portal</h3>
          {v.length ? v.map((x) => <p key={x.id} className="flex flex-wrap justify-between gap-2 border-t border-line py-2 text-sm"><span>{d.texto(x.email)} · {x.relation}</span>
            {x.revoked_at ? <Selo tipo="neutro">Encerrado</Selo> : <button type="button" className="btn-link" onClick={async () => { if (confirm("Encerrar este acesso?") && await acao(() => q(sb.from("patient_access").update({ revoked_at: new Date().toISOString() }).eq("id", x.id).select("id").single()), "Acesso encerrado.")) r.recarregar(); }}>Encerrar</button>}</p>) : <p className="hint">Ninguém vinculado.</p>}
        </div>
        <div className="card"><h3 className="mb-3">Vincular conta</h3>
          <Form onSubmit={async (f, form) => { await q(sb.rpc("link_access", { p_patient: p.id, p_email: f.email, p_relation: f.relacao })); form.reset(); setEmail(""); r.recarregar(); }}>
            <p className="hint">Envie antes o convite em Authentication &gt; Users, no Supabase, e confira o vínculo legal do responsável.</p>
            <Campo label="Contas sem vínculo"><select value={soltas.some((c) => c.email === email) ? email : ""} onChange={(e) => setEmail(e.target.value)}>
              <option value="">Escolha uma conta ou digite abaixo</option>{soltas.map((c) => <option key={c.email} value={c.email}>{c.email} · {c.google ? "Google" : "senha"} · {data(c.created_at)}</option>)}</select></Campo>
            <Campo label="E-mail da conta"><input name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>
            <Campo label="Relação"><select name="relacao"><Opcoes itens={p.faixa === "crianca" ? [["responsavel", "Responsável"]] : [["titular", "Titular"], ["responsavel", "Responsável"]]} /></select></Campo>
            <button className="btn">Vincular</button>
          </Form>
        </div>
        <div className="card"><h3 className="mb-2">Aceites</h3>
          {a.length ? a.map((x, n) => <p key={n} className="border-t border-line py-2 text-sm">{x.consent_versions.title} · {x.consent_versions.version} · {d.texto(quem(v, x.user_id))} · {data(x.accepted_at)}{x.revoked_at ? " · revogado" : ""}</p>) : <p className="hint">Nenhum aceite.</p>}
        </div>
      </Sensivel>
    )}</Espera>
  );
}

function Contratos({ p }: T) {
  const acao = useAcao();
  const aviso = useAviso();
  const [vinculo, setVinculo] = useState<Plano | null>(null);
  const [manual, setManual] = useState(false);
  const r = useDados(async () => {
    let lista = await de<Contrato>("contracts", p.id, "version");
    let faltas: string[] = [];
    if (lista.some((c) => c.status === "draft" && c.requested_by)) {
      faltas = (await q<{ faltas: string[] } | null>(sb.rpc("refresh_contract", { p_patient: p.id })))?.faltas ?? [];
      lista = await de<Contrato>("contracts", p.id, "version");
    }
    return { lista, faltas,
      planos: (await q<Plano[]>(sb.from("service_plans").select("*").order("sort_order"))).filter((s) => s.is_active),
      atual: (await q<any>(sb.from("patient_identity").select("plan_id").eq("patient_id", p.id).single())).plan_id as string | null };
  }, [p.id]);
  return (
    <Espera r={r}>{({ lista, faltas, planos, atual }) => {
      const rascunho = lista.find((c) => c.status === "draft");
      const vigente = lista.find((c) => !c.superseded_at && c.status !== "draft");
      const antigos = lista.filter((c) => c !== vigente && c !== rascunho);
      const base = rascunho ?? vigente;
      return (
        <>
          <h3>Vincular plano</h3>
          <p className="hint">Ao escolher, o contrato é gerado com os dados da ficha e do perfil profissional.</p>
          <GradePlanos planos={planos} atual={atual} onEscolher={setVinculo} />
          {vinculo && (
            <Modal titulo="Vincular plano e gerar contrato" onClose={() => setVinculo(null)}>
              <Form onSubmit={async (f) => {
                const x = await q<{ status: string; faltas: string[] }>(sb.rpc("choose_plan", { p_patient: p.id, p_plan: vinculo.id, p_format: f.formato ?? null }));
                setVinculo(null); r.recarregar();
                aviso(x.status === "pending_signature" ? "Contrato gerado e liberado para assinatura." : x.faltas.length ? "Rascunho gerado. Veja o que falta preencher." : "Rascunho gerado. Confira e emita.");
              }}>
                <p><b>{vinculo.name}</b></p>
                {(vinculo.modality === "package" || vinculo.modality === "recurring") && <Campo label="Formato"><select name="formato"><option value="presencial">Presencial</option><option value="online">Online</option><option value="hibrido">Híbrido</option></select></Campo>}
                {vigente?.status === "signed" && <p className="alert">Já existe contrato assinado. O novo fica em rascunho até você emitir.</p>}
                <button className="btn">Gerar contrato</button>
              </Form>
            </Modal>
          )}
          {!!faltas.length && <div className="alert"><b>Falta preencher:</b><ul>{faltas.map((f) => <li key={f}>☐ {f}</li>)}</ul>
            <p className="mt-2"><Link className="btn-link" href={`/painel/pacientes/${p.id}/ficha`}>Abrir ficha</Link> · <Link className="btn-link" href="/painel/planos">Perfil profissional</Link></p></div>}
          <Sensivel>
            {rascunho && (
              <div className="space-y-3">
                <p><b>Prévia da versão {rascunho.version}</b> {seloContrato("draft")}</p>
                <Folha c={rascunho} />
                {!faltas.length && <div className="text-center"><button type="button" className="btn" onClick={async () => {
                  if (confirm("Emitir para assinatura? O texto não poderá mais ser alterado e substitui o contrato vigente.") && await acao(() => q(sb.rpc("issue_contract", { p_contract: rascunho.id })), "Contrato emitido.")) r.recarregar();
                }}>Emitir para assinatura</button></div>}
              </div>
            )}
            {base && planos.length > 0 && (
              <details className="card" open={manual} onToggle={(e) => setManual(e.currentTarget.open)}>
                <summary><b>Ajustar valor, datas ou condições</b></summary>
                <Form className="mt-4 space-y-4" onSubmit={async (f) => {
                  const v = centavos(f.valor);
                  if (!v) throw { code: "P0001", message: "Informe o valor em reais, por exemplo 150,00." };
                  await q(sb.rpc("save_contract_draft", { p_patient: p.id, p_plan: f.plano, p_price_cents: v, p_price_note: f.observacao, p_format: f.formato, p_start: f.inicio, p_hours: +f.horas, p_extra: f.extra }));
                  setManual(false); aviso("Rascunho salvo. Confira a prévia e emita."); r.recarregar();
                }}>
                  <Campo label="Plano"><select name="plano" defaultValue={base.plan_id ?? atual ?? ""}>{planos.map((s) => <option key={s.id} value={s.id}>{s.name} · {reais(s.price_cents)}</option>)}</select></Campo>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Campo label="Valor combinado (R$)"><input name="valor" required inputMode="decimal" defaultValue={base.price_cents ? reais(base.price_cents) : ""} /></Campo>
                    <Campo label="Formato"><select name="formato" defaultValue={base.format ?? "presencial"}><option value="presencial">Presencial</option><option value="online">Online</option><option value="hibrido">Híbrido</option></select></Campo>
                    <Campo label="Início"><input name="inicio" type="date" required defaultValue={base.start_date ?? hoje()} /></Campo>
                    <Campo label="Antecedência para cancelar (h)"><input name="horas" type="number" min={0} max={168} required defaultValue={base.cancellation_hours} /></Campo>
                  </div>
                  <Campo label="Observação (obrigatória se o valor divergir do plano)"><textarea name="observacao" maxLength={500} defaultValue={base.price_note ?? ""} /></Campo>
                  <Campo label="Condições adicionais"><textarea name="extra" maxLength={8000} defaultValue={base.extra_terms ?? ""} /></Campo>
                  <p className="alert">As cláusulas padrão precisam de revisão jurídica e de supervisão antes do uso real.</p>
                  <button className="btn">Salvar rascunho</button>
                </Form>
              </details>
            )}
            {vigente && (
              <div className="space-y-3">
                <p><b>Vigente: versão {vigente.version}</b> {seloContrato(vigente.status)} {vigente.signed_at && <span className="hint">em {dataHora(vigente.signed_at)}</span>}</p>
                <Folha c={vigente} />
                <details className="card"><summary>Invalidar este contrato</summary>
                  <Form className="mt-3 space-y-3" onSubmit={async (f) => {
                    if (!confirm("Invalidar o contrato? O registro é mantido no histórico.")) return;
                    await q(sb.rpc("void_contract", { p_contract: vigente.id, p_reason: f.motivo })); aviso("Contrato invalidado."); r.recarregar();
                  }}><Campo label="Justificativa"><input name="motivo" required minLength={5} maxLength={500} /></Campo><button className="btn-ghost">Invalidar</button></Form>
                </details>
              </div>
            )}
            {!!antigos.length && <div className="card space-y-2"><h3>Histórico</h3>{antigos.map((c) => <details key={c.id}><summary>Versão {c.version} · {c.status === "signed" ? "assinada (substituída)" : "invalidada"}</summary><div className="mt-3"><Folha c={c} /></div></details>)}</div>}
          </Sensivel>
        </>
      );
    }}</Espera>
  );
}

function Registro({ p, onRetomar }: T) {
  const r = useDados(async () => ({ regs: await de("clinical_records", p.id, "session_date"), ag: await de("appointments", p.id, "starts_at") }), [p.id]);
  return (
    <Espera r={r}>{({ regs, ag }) => (
      <>
        <Sensivel>
          <div className="card">
            <h3 className="mb-1">Novo registro de sessão</h3><p className="hint mb-4">Faz parte do prontuário: não pode ser editado nem apagado (use adendo). O paciente tem direito de acesso mediante pedido.</p>
            <Form onSubmit={async (f, form) => {
              if (!confirm("O registro não poderá ser editado. Salvar?")) return;
              await q(sb.from("clinical_records").insert({ patient_id: p.id, session_date: f.dia, content: f.sintese.trim(), procedures: f.procedimentos.trim() || null,
                agreements: f.combinados.trim() || null, next_focus: f.retomar.trim() || null, addendum_of: f.adendo || null }));
              form.reset(); r.recarregar(); onRetomar?.();
            }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="Data da sessão"><input name="dia" type="date" required defaultValue={hoje()} /></Campo>
                <Campo label="Adendo a"><select name="adendo"><option value="">Registro novo</option>{regs.map((x) => <option key={x.id} value={x.id}>{data(x.session_date)} · {x.content.slice(0, 40)}</option>)}</select></Campo>
              </div>
              <Campo label="Síntese"><textarea name="sintese" required maxLength={20000} /></Campo>
              <Campo label="Procedimentos"><textarea name="procedimentos" maxLength={4000} /></Campo>
              <Campo label="Combinados"><textarea name="combinados" maxLength={4000} /></Campo>
              <Campo label="Para retomar" dica="Aparece em destaque na ficha antes da próxima sessão."><textarea name="retomar" maxLength={2000} /></Campo>
              <button className="btn">Registrar</button>
            </Form>
          </div>
          {regs.map((x) => (
            <details key={x.id} className="card"><summary><b>{data(x.session_date)}</b>{x.addendum_of && " · adendo"}</summary>
              {[["Síntese", x.content], ["Procedimentos", x.procedures], ["Combinados", x.agreements], ["Para retomar", x.next_focus]].filter((l) => l[1]).map(([a, b]) => <div key={a} className="mt-3"><p className="label">{a}</p><p className="whitespace-pre-wrap">{b}</p></div>)}
            </details>
          ))}
        </Sensivel>
        <div className="card"><h3 className="mb-2">Sessões na agenda</h3>
          {ag.length ? ag.map((s) => <p key={s.id} className="border-t border-line py-2 text-sm">{quando(s.starts_at)} · {formato(s.mode)} · {situacaoSessao[s.status]}</p>) : <p className="hint">Nenhuma sessão. <Link className="btn-link" href="/painel/agenda">Abrir agenda</Link></p>}
        </div>
      </>
    )}</Espera>
  );
}

function Acompanhamento({ p }: T) {
  const acao = useAcao();
  const aviso = useAviso();
  const r = useDados(async () => ({ planos: await de("follow_up_plans", p.id, "updated_at"), notas: await q<any[]>(sb.from("plan_private_notes").select("plan_id,content").eq("patient_id", p.id)),
    ciencias: await de("plan_acknowledgements", p.id, "acked_at"), v: await vinculos(p.id) }), [p.id]);
  return (
    <Espera r={r}>{(d) => (
      <Sensivel>
        <p className="hint">Plano de acompanhamento em linguagem simples. Sem diagnóstico nem detalhes sensíveis.</p>
        {[...d.planos, {} as any].map((x) => {
          const nota = d.notas.find((n) => n.plan_id === x.id)?.content ?? "";
          return (
            <details key={x.id ?? "novo"} className="card" open={!d.planos.length}>
              <summary><b>{x.id ? `Plano · versão ${x.version} · ${x.status}${x.published ? " · visível" : " · rascunho"}` : "Novo plano de acompanhamento"}</b></summary>
              <Form className="mt-4 space-y-4" onSubmit={async (f) => {
                const dados = { audience: f.audience, goal: f.goal.trim(), frequency: f.frequency, mode: f.mode, status: f.status, milestones: f.milestones.trim() || null,
                  next_review: f.review || null, guidance: f.guidance.trim() || null, guardian_disclosure_confirmed: f.confirma === "on", published: f.visivel === "on" };
                if (p.faixa !== "crianca" && f.audience !== "titular" && f.confirma !== "on") throw { code: "P0001", message: "Confirme que o responsável recebe apenas o essencial." };
                const salvo = await q<{ id: string }>(x.id ? sb.from("follow_up_plans").update(dados).eq("id", x.id).select("id").single() : sb.from("follow_up_plans").insert({ patient_id: p.id, ...dados }).select("id").single());
                if (f.nota.trim() || nota) await q(sb.from("plan_private_notes").upsert({ plan_id: salvo.id, patient_id: p.id, content: f.nota.trim() }, { onConflict: "plan_id" }));
                aviso("Plano salvo."); r.recarregar();
              }}>
                <Campo label="Objetivo terapêutico geral"><textarea name="goal" required maxLength={600} defaultValue={x.goal ?? ""} /></Campo>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Campo label="Frequência"><select name="frequency" defaultValue={x.frequency}><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option><option value="a_combinar">A combinar</option></select></Campo>
                  <Campo label="Modalidade"><select name="mode" defaultValue={x.mode}><option value="presencial">Presencial</option><option value="online">Online</option><option value="hibrido">Online e presencial</option></select></Campo>
                  <Campo label="Status"><select name="status" defaultValue={x.status}><option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="concluido">Concluído</option></select></Campo>
                </div>
                <Campo label="Marcos e revisões"><textarea name="milestones" maxLength={2000} defaultValue={x.milestones ?? ""} /></Campo>
                <Campo label="Próxima revisão"><input name="review" type="date" defaultValue={x.next_review ?? ""} /></Campo>
                <Campo label="Orientações para quem lê"><textarea name="guidance" maxLength={2000} defaultValue={x.guidance ?? ""} /></Campo>
                <Campo label="Destinatário no portal"><select name="audience" defaultValue={x.audience}><Opcoes itens={publico(p.faixa)} /></select></Campo>
                {p.faixa !== "crianca" && <Marcar name="confirma" defaultChecked={x.guardian_disclosure_confirmed}>Se o responsável for ler: revisei e ele recebe apenas o estritamente essencial.</Marcar>}
                <Marcar name="visivel" defaultChecked={x.published}>Visível no portal</Marcar>
                <Campo label="Observações privativas do plano (nunca aparecem no portal)"><textarea name="nota" maxLength={4000} defaultValue={nota} /></Campo>
                <div className="flex gap-2"><button className="btn">Salvar plano</button>
                  {x.id && !x.published && <button type="button" className="btn-ghost" onClick={async () => { if (confirm("Apagar este rascunho?") && await acao(() => q(sb.from("follow_up_plans").delete().eq("id", x.id).select("id").single()), "Rascunho apagado.")) r.recarregar(); }}>Apagar rascunho</button>}</div>
                {d.ciencias.filter((k) => k.plan_id === x.id).map((k, n) => <p key={n} className="hint">Ciência da versão {k.version}: {quem(d.v, k.user_id)} em {dataHora(k.acked_at)}</p>)}
              </Form>
            </details>
          );
        })}
      </Sensivel>
    )}</Espera>
  );
}

function Respostas({ p }: T) {
  const r = useDados(async () => ({ v: await vinculos(p.id), an: await de("anamneses", p.id, "submitted_at", "created_by,answers,submitted_at"), ck: await de("checkins", p.id, "created_at") }), [p.id]);
  return (
    <Espera r={r}>{({ v, an, ck }) => (
      <Sensivel>
        <div className="card"><h3 className="mb-2">Anamneses enviadas</h3>
          {an.length ? an.map((x, n) => <div key={n} className="border-t border-line py-3"><p className="hint">{quem(v, x.created_by)} · {x.submitted_at ? data(x.submitted_at) : "rascunho"}</p>
            {Object.entries(x.answers as Record<string, string>).map(([k, val]) => <p key={k} className="whitespace-pre-wrap"><b>{k}:</b> {val || "—"}</p>)}</div>) : <p className="hint">Nenhuma enviada.</p>}
        </div>
        <div className="card"><h3 className="mb-2">Check-ins</h3>
          {ck.length ? ck.map((c, n) => <p key={n} className="border-t border-line py-2 text-sm whitespace-pre-wrap">{data(c.created_at)} · {quem(v, c.created_by)} · humor {c.mood}/5, ansiedade {c.anxiety}/10, sono {c.sleep}/5{c.note ? "\n" + c.note : ""}</p>) : <p className="hint">Sem registros.</p>}
        </div>
      </Sensivel>
    )}</Espera>
  );
}

function Privado({ p }: T) {
  const r = useDados(() => de("private_notes", p.id, "created_at"), [p.id]);
  return (
    <Espera r={r}>{(notas) => (
      <Sensivel>
        <div className="card">
          <h3 className="mb-1">Anotação só minha</h3>
          <p className="hint mb-4">Hipóteses e impressões. Só o perfil da psicóloga lê: não aparece no portal, em relatórios, recibos ou documentos. Pedidos legais de acesso devem ser avaliados caso a caso.</p>
          <Form onSubmit={async (f, form) => { await q(sb.from("private_notes").insert({ patient_id: p.id, content: f.nota.trim() })); form.reset(); r.recarregar(); }}>
            <textarea name="nota" aria-label="Anotação" required maxLength={20000} />
            <button className="btn">Salvar anotação</button>
          </Form>
        </div>
        {notas.map((x) => <div key={x.id} className="card"><p className="hint">{dataHora(x.created_at)}</p><p className="whitespace-pre-wrap">{x.content}</p></div>)}
      </Sensivel>
    )}</Espera>
  );
}

function Publicar({ p }: T) {
  const acao = useAcao();
  const [destino, setDestino] = useState(publico(p.faixa)[0][0]);
  const r = useDados(async () => ({ v: await vinculos(p.id), res: await de("shared_evolution", p.id, "published_at"), doc: await de("shared_documents", p.id, "published_at") }), [p.id]);
  return (
    <Espera r={r}>{({ v, res, doc }) => {
      const veem = v.filter((x) => !x.revoked_at && (destino === "ambos" || x.relation === destino)).map((x) => x.email);
      const itens: [string, any][] = [...res.map((x): [string, any] => ["shared_evolution", x]), ...doc.map((x): [string, any] => ["shared_documents", x])];
      return (
        <Sensivel>
          <div className="card">
            <h3 className="mb-1">Publicar no portal</h3><p className="hint mb-4">Escreva um texto próprio para quem vai ler. Nunca cole o prontuário nem a anotação privada.</p>
            <Form onSubmit={async (f, form) => {
              if (p.faixa !== "crianca" && destino !== "titular" && f.confirma !== "on") throw { code: "P0001", message: "Confirme que o responsável recebe apenas o essencial." };
              if (!confirm("Publicar no portal?")) return;
              const base = { patient_id: p.id, audience: destino, title: f.titulo.trim(), body: f.texto.trim(), guardian_disclosure_confirmed: f.confirma === "on" };
              await q(f.tipo === "resumo" ? sb.from("shared_evolution").insert({ ...base, session_date: f.dia || hoje() }) : sb.from("shared_documents").insert({ ...base, kind: f.tipo }));
              form.reset(); r.recarregar();
            }}>
              <Campo label="Tipo"><select name="tipo"><option value="resumo">Resumo de evolução</option><option value="orientacao">Orientação</option><option value="declaracao">Declaração</option><option value="atestado">Atestado</option><option value="relatorio">Relatório</option><option value="laudo">Laudo</option><option value="parecer">Parecer</option></select></Campo>
              <Campo label="Destinatário"><select value={destino} onChange={(e) => setDestino(e.target.value)}><Opcoes itens={publico(p.faixa)} /></select></Campo>
              <p className="alert">Quem verá: {veem.join(", ") || "ninguém com acesso no momento"}</p>
              {p.faixa !== "crianca" && destino !== "titular" && <Marcar name="confirma">Revisei: o responsável recebe apenas o estritamente essencial.</Marcar>}
              <Campo label="Data da sessão (resumos)"><input name="dia" type="date" /></Campo>
              <Campo label="Título"><input name="titulo" required maxLength={120} /></Campo>
              <Campo label="Texto"><textarea name="texto" required maxLength={4000} /></Campo>
              <p className="hint">Texto no portal não tem assinatura digital. Documento com valor formal precisa ser assinado e entregue com protocolo.</p>
              <button className="btn">Publicar</button>
            </Form>
          </div>
          <div className="card"><h3 className="mb-2">Publicados</h3>
            {itens.length ? itens.map(([t, x]) => <p key={x.id} className="flex flex-wrap justify-between gap-2 border-t border-line py-2 text-sm"><span>{data(x.published_at)} · {x.title} · {x.audience}</span>
              {x.revoked_at ? <Selo tipo="neutro">Retirado</Selo> : <button type="button" className="btn-link" onClick={async () => { if (confirm("Retirar do portal?") && await acao(() => q(sb.from(t).update({ revoked_at: new Date().toISOString() }).eq("id", x.id).select("id").single()), "Retirado.")) r.recarregar(); }}>Retirar</button>}</p>) : <p className="hint">Nada publicado.</p>}
          </div>
        </Sensivel>
      );
    }}</Espera>
  );
}

function Pedidos({ p }: T) {
  const aviso = useAviso();
  const r = useDados(() => de("data_requests", p.id, "created_at"), [p.id]);
  return (
    <Espera r={r}>{(l) => !l.length ? <Vazio>Nenhum pedido.</Vazio> : (
      <Sensivel>{l.map((x) => (
        <div key={x.id} className="card"><h3>{x.kind} · {data(x.created_at)}</h3><p className="my-2 whitespace-pre-wrap">{x.message}</p>
          <Form onSubmit={async (f) => { await q(sb.from("data_requests").update({ status: f.s, response: f.resposta.trim(), resolved_at: f.s === "concluida" ? new Date().toISOString() : null }).eq("id", x.id).select("id").single()); aviso("Resposta salva."); r.recarregar(); }}>
            <Campo label="Situação"><select name="s" defaultValue={x.status}><option value="aberta">Aberta</option><option value="em_analise">Em análise</option><option value="concluida">Concluída</option></select></Campo>
            <Campo label="Resposta (visível a quem pediu)"><textarea name="resposta" maxLength={2000} defaultValue={x.response ?? ""} /></Campo>
            <button className="btn">Salvar</button>
          </Form>
        </div>
      ))}</Sensivel>
    )}</Espera>
  );
}
