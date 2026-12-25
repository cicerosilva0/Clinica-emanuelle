import { useState } from "react";
import { imprimir } from "../components/Contrato";
import { GradePlanos, type Plano } from "../components/Planos";
import { MODELOS, profissionalPadrao } from "../lib/modelos";
import { q, sb } from "../lib/supabase";
import { Campo, Espera, Form, Marcar, Modal, Opcoes, Selo, Sensivel, Titulo, useAcao, useAviso, useDados, useDiscreto, Vazio } from "../lib/ui";
import { centavos, data, hoje, reais, um } from "../lib/util";
import { pacientes } from "./comum";

export type Modulos = { id: string; label: string; enabled: boolean }[];

export function PlanosPerfil() {
  const aviso = useAviso();
  const [edit, setEdit] = useState<Partial<Plano> | null>(null);
  const r = useDados(async () => ({
    planos: await q<Plano[]>(sb.from("service_plans").select("*").order("sort_order").order("name")),
    perfil: await q<any>(sb.from("professional_profile").select("*").single()),
    cfg: await q<any>(sb.from("practice_settings").select("pix_key,pix_holder").single()),
  }), []);
  return (
    <Espera r={r}>{({ planos, perfil, cfg }) => (
      <>
        <Titulo sobre="Ajustes" titulo="Planos e valores"><button type="button" className="btn" onClick={() => setEdit({})}>Novo plano</button></Titulo>
        <p className="hint">Valores visíveis só para quem está logado. O site público não mostra preços.</p>
        <GradePlanos planos={planos} extra={(p) => <button type="button" className="btn-link mt-3" onClick={() => setEdit(p)}>Editar</button>} />
        {edit && (
          <Modal titulo={edit.id ? "Editar plano" : "Novo plano"} onClose={() => setEdit(null)}>
            <Form onSubmit={async (f) => {
              const valor = centavos(f.valor);
              if (!valor) throw { code: "P0001", message: "Informe o valor em reais, por exemplo 150,00." };
              const o: any = { name: f.nome.trim(), modality: f.modalidade, price_cents: valor, billing_cycle: f.ciclo, sessions_per_cycle: +f.sessoes || null, duration_minutes: +f.duracao, sort_order: +f.ordem, is_active: f.ativo === "on" };
              if (edit.id) await q(sb.from("service_plans").update({ ...o, updated_at: new Date().toISOString() }).eq("id", edit.id).select("id").single());
              else await q(sb.from("service_plans").insert({ ...o, slug: "plano-" + Date.now().toString(36) }));
              setEdit(null); aviso("Plano salvo."); r.recarregar();
            }}>
              <Campo label="Nome"><input name="nome" required maxLength={120} defaultValue={edit.name} /></Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Valor (R$)"><input name="valor" required inputMode="decimal" defaultValue={edit.price_cents ? reais(edit.price_cents) : ""} /></Campo>
                <Campo label="Modalidade"><select name="modalidade" defaultValue={edit.modality ?? "in_person"}><Opcoes itens={[["in_person", "Presencial"], ["online", "Online"], ["package", "Pacote"], ["recurring", "Recorrente"]]} /></select></Campo>
                <Campo label="Cobrança"><select name="ciclo" defaultValue={edit.billing_cycle ?? "per_session"}><Opcoes itens={[["per_session", "Por sessão"], ["monthly", "Por mês"], ["evaluation", "Avaliação"]]} /></select></Campo>
                <Campo label="Sessões no ciclo"><input name="sessoes" type="number" min={1} max={31} defaultValue={edit.sessions_per_cycle ?? ""} /></Campo>
                <Campo label="Minutos"><input name="duracao" type="number" min={10} max={240} required defaultValue={edit.duration_minutes ?? 50} /></Campo>
                <Campo label="Ordem"><input name="ordem" type="number" defaultValue={edit.sort_order ?? 100} /></Campo>
              </div>
              <Marcar name="ativo" defaultChecked={edit.is_active ?? true}>Plano ativo (aparece no portal)</Marcar>
              <button className="btn">Salvar</button>
            </Form>
          </Modal>
        )}
        <Sensivel>
          <div className="card">
            <h3 className="mb-3">Dados profissionais (vão para o contrato)</h3>
            {(!perfil.crp || perfil.crp === "00/00000" || !perfil.address) && <p className="alert mb-4">Preencha o CRP e o endereço: sem eles o contrato não é liberado para assinatura.</p>}
            <Form onSubmit={async (f) => {
              await q(sb.from("professional_profile").update({ full_name: f.full_name.trim(), crp: f.crp.trim() || null, city: f.city.trim() || null, address: f.address.trim() || null, updated_at: new Date().toISOString() }).eq("id", true).select("id").single());
              aviso("Dados profissionais salvos."); r.recarregar();
            }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="Nome completo"><input name="full_name" required maxLength={200} defaultValue={perfil.full_name} /></Campo>
                <Campo label="CRP"><input name="crp" maxLength={20} placeholder="11/00000" defaultValue={perfil.crp ?? ""} /></Campo>
                <Campo label="Cidade"><input name="city" maxLength={120} defaultValue={perfil.city ?? ""} /></Campo>
                <Campo label="Endereço de atendimento"><input name="address" maxLength={300} defaultValue={perfil.address ?? ""} /></Campo>
              </div>
              <button className="btn">Salvar dados</button>
            </Form>
          </div>
          <div className="card">
            <h3 className="mb-3">Recebimento por Pix</h3>
            <Form onSubmit={async (f) => { await q(sb.from("practice_settings").update({ pix_key: f.pix.trim() || null, pix_holder: f.titular.trim() || null, updated_at: new Date().toISOString() }).eq("id", true).select("id").single()); aviso("Chave Pix salva."); r.recarregar(); }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="Chave Pix"><input name="pix" maxLength={140} defaultValue={cfg.pix_key ?? ""} /></Campo>
                <Campo label="Nome do titular"><input name="titular" maxLength={100} defaultValue={cfg.pix_holder ?? ""} /></Campo>
              </div>
              <button className="btn">Salvar Pix</button>
            </Form>
          </div>
        </Sensivel>
      </>
    )}</Espera>
  );
}

export function DocumentosTermos() {
  const d = useDiscreto();
  const aviso = useAviso();
  const [modelo, setModelo] = useState(MODELOS[0].id);
  const [pid, setPid] = useState("");
  const [hora, setHora] = useState("");
  const [dia, setDia] = useState(hoje());
  const [editado, setEditado] = useState<string | null>(null);
  const r = useDados(async () => ({
    pac: await pacientes(),
    fichas: await q<any[]>(sb.from("patient_identity").select("patient_id,guardian_name")),
    perfil: await q<any>(sb.from("professional_profile").select("*").single()),
    termos: await q<any[]>(sb.from("consent_versions").select("kind,version,title,active,published_at").order("published_at", { ascending: false })),
  }), []);
  return (
    <Espera r={r}>{({ pac, fichas, perfil, termos }) => {
      const m = MODELOS.find((x) => x.id === modelo)!;
      const p = pac.find((x) => x.id === pid);
      const texto = editado ?? m.texto({ paciente: p?.nome ?? "", responsavel: um<any>(fichas.filter((f) => f.patient_id === pid))?.guardian_name ?? "",
        profissional: perfil.full_name || profissionalPadrao, crp: perfil.crp ?? "", cidade: perfil.city ?? "", data: data(dia), hora });
      const zera = (fn: () => void) => { fn(); setEditado(null); };
      return (
        <>
          <Titulo sobre="Documentos" titulo="Documentos de apoio" />
          <Sensivel>
            <div className="card space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Modelo"><select value={modelo} onChange={(e) => zera(() => setModelo(e.target.value))}><Opcoes itens={MODELOS.map((x) => [x.id, x.titulo])} /></select></Campo>
                <Campo label="Paciente"><select value={pid} onChange={(e) => zera(() => setPid(e.target.value))}><option value="">Em branco</option>{pac.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {d.nome(x.nome)}</option>)}</select></Campo>
                <Campo label="Data"><input type="date" value={dia} onChange={(e) => zera(() => setDia(e.target.value || hoje()))} /></Campo>
                <Campo label="Horário (ex.: 14h às 14h50)"><input value={hora} onChange={(e) => zera(() => setHora(e.target.value))} /></Campo>
              </div>
              <Campo label="Texto (pode editar antes de imprimir)"><textarea className="!min-h-80" value={texto} onChange={(e) => setEditado(e.target.value)} /></Campo>
              <p className="hint">Modelos de apoio: revise com o jurídico e a supervisão antes de usar.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn" onClick={() => { const a = document.createElement("article"); a.className = "sheet"; a.textContent = texto; imprimir(a); }}>Imprimir ou salvar em PDF</button>
                <PublicarModelo pid={pid} titulo={m.titulo} kind={m.kind} texto={texto} menor={!!p && p.faixa !== "adulto"} faixa={p?.faixa} onOk={() => aviso("Publicado no portal.")} />
              </div>
            </div>
          </Sensivel>

          <Titulo titulo="Termos do portal" />
          <div className="card">{termos.length ? termos.map((v) => <p key={v.kind + v.version} className="border-t border-line py-2 text-sm">{v.title} · {v.kind} · {v.version} {v.active && <Selo tipo="ok">vigente</Selo>}</p>) : <p className="hint">Nenhum termo publicado.</p>}</div>
          <details className="card"><summary><b>Publicar nova versão de termo</b></summary>
            <Form className="mt-4 space-y-4" onSubmit={async (f, form) => {
              if (!confirm("Publicar torna esta versão vigente e exige novo aceite de todos. Continuar?")) return;
              await q(sb.rpc("publish_document", { p_kind: f.kind, p_version: f.version, p_title: f.title, p_body: f.body })); form.reset(); r.recarregar();
            }}>
              <p className="alert">Publique somente textos revisados.</p>
              <Campo label="Documento"><select name="kind"><Opcoes itens={[["politica", "Política de privacidade"], ["tcle", "TCLE"], ["assentimento", "Assentimento"], ["uso_portal", "Uso do portal"]]} /></select></Campo>
              <Campo label="Versão"><input name="version" required /></Campo>
              <Campo label="Título"><input name="title" required /></Campo>
              <Campo label="Texto completo"><textarea name="body" required maxLength={60000} /></Campo>
              <button className="btn">Publicar</button>
            </Form>
          </details>
        </>
      );
    }}</Espera>
  );
}

function PublicarModelo({ pid, titulo, kind, texto, menor, faixa, onOk }: { pid: string; titulo: string; kind: string; texto: string; menor: boolean; faixa?: string; onOk: () => void }) {
  const acao = useAcao();
  return (
    <button type="button" className="btn-ghost" disabled={!pid} onClick={async () => {
      if (!confirm(menor ? "Publicar no portal do responsável? Confirme que o texto traz só o essencial." : "Publicar no portal do paciente?")) return;
      if (await acao(() => q(sb.from("shared_documents").insert({ patient_id: pid, kind, title: titulo, body: texto, audience: menor ? "responsavel" : "titular", guardian_disclosure_confirmed: faixa !== "adulto" && menor })))) onOk();
    }}>Publicar no portal</button>
  );
}

const salvarModulos = (m: Modulos) => q(sb.from("practice_settings").update({ modules: m, updated_at: new Date().toISOString() }).eq("id", true).select("id").single());

export function Abas({ onMudou }: { onMudou: () => void }) {
  const acao = useAcao();
  const r = useDados(async () => (await q<{ modules: Modulos }>(sb.from("practice_settings").select("modules").single())).modules, []);
  async function gravar(m: Modulos) { if (await acao(() => salvarModulos(m), "Menu atualizado.")) { r.recarregar(); onMudou(); } }
  return (
    <Espera r={r}>{(mods) => (
      <>
        <Titulo sobre="Ajustes" titulo="Abas sob medida" />
        <p className="hint">Ligue só o que usa. As abas ligadas aparecem no menu.</p>
        <div className="card space-y-3">{mods.map((m) => <Marcar key={m.id} checked={m.enabled} onChange={(e) => gravar(mods.map((x) => x.id === m.id ? { ...x, enabled: e.target.checked } : x))}>{m.label}</Marcar>)}</div>
        <div className="card">
          <Form onSubmit={async (f, form) => {
            const id = f.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
            if (id.length < 2 || mods.some((m) => m.id === id)) throw { code: "P0001", message: "Escolha outro nome para a aba." };
            form.reset(); await gravar([...mods, { id, label: f.nome.trim(), enabled: true }]);
          }}>
            <Campo label="Criar aba própria"><input name="nome" required maxLength={40} placeholder="Ex.: Parcerias" /></Campo>
            <button className="btn-ghost">Criar aba</button>
          </Form>
        </div>
      </>
    )}</Espera>
  );
}

export function Modulo({ id, label }: { id: string; label: string }) {
  const acao = useAcao();
  const d = useDiscreto();
  const r = useDados(() => q<any[]>(sb.from("module_items").select("*").eq("module", id).order("created_at", { ascending: false })), [id]);
  return (
    <>
      <Titulo sobre="Aba" titulo={label} />
      {id === "supervisao" && <p className="alert">Não identifique pacientes nas anotações de supervisão.</p>}
      <div className="card">
        <Form onSubmit={async (f, form) => { await q(sb.from("module_items").insert({ module: id, title: f.titulo.trim(), details: f.detalhes.trim() || null })); form.reset(); r.recarregar(); }}>
          <Campo label="Título"><input name="titulo" required maxLength={160} /></Campo>
          <Campo label="Detalhes" dica="Controle administrativo. Não registre conteúdo clínico aqui."><textarea name="detalhes" maxLength={2000} /></Campo>
          <button className="btn">Adicionar</button>
        </Form>
      </div>
      <Espera r={r}>{(l) => !l.length ? <Vazio>Nada por aqui ainda.</Vazio> : <>{l.map((x) => (
        <div key={x.id} className="card">
          <p><b>{d.texto(x.title)}</b></p>{x.details && <p className="whitespace-pre-wrap text-sm">{d.texto(x.details)}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <select aria-label="Situação" className="!w-auto" value={x.status} onChange={async (e) => { if (await acao(() => q(sb.from("module_items").update({ status: e.target.value }).eq("id", x.id)))) r.recarregar(); }}>
              <option value="aberto">Aberto</option><option value="em_andamento">Em andamento</option><option value="concluido">Concluído</option></select>
            <button type="button" className="btn-link !text-danger" onClick={async () => { if (confirm("Excluir este item?") && await acao(() => q(sb.from("module_items").delete().eq("id", x.id)), "Excluído.")) r.recarregar(); }}>Excluir</button>
          </div>
        </div>
      ))}</>}</Espera>
    </>
  );
}
