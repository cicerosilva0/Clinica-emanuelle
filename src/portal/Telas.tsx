import { Link } from "../lib/router";
import { q, sb } from "../lib/supabase";
import { Campo, Espera, Form, Marcar, Selo, Sensivel, Titulo, useAcao, useAviso, useDados, Vazio } from "../lib/ui";
import { data, dataHora, formato, quando, situacaoSessao } from "../lib/util";
import type { Pessoa } from "./Portal";

type P = { p: Pessoa };

export function Sessoes({ p }: P) {
  const r = useDados(async () => ({
    todas: await q<any[]>(sb.from("appointments").select("id,starts_at,duration_min,mode,status,meeting_link,location").eq("patient_id", p.id).order("starts_at", { ascending: false }).limit(100)),
    livres: await q<any[]>(sb.from("appointments").select("id,starts_at,mode").eq("status", "livre").gt("starts_at", new Date().toISOString()).order("starts_at").limit(20)),
  }), [p.id]);
  return (
    <Espera r={r}>{({ todas, livres }) => {
      const agora = Date.now();
      const proximas = todas.filter((s) => s.status === "agendada" && +new Date(s.starts_at) + s.duration_min * 60000 >= agora).reverse();
      const antes = todas.filter((s) => !proximas.includes(s)).slice(0, 12);
      return (
        <>
          <Titulo sobre="Sessões" titulo="Próximos encontros" />
          {!proximas.length && <Vazio>Nenhuma sessão agendada.</Vazio>}
          {proximas.map((s) => (
            <div key={s.id} className="card">
              <p><b>{quando(s.starts_at)}</b> · {s.duration_min} min <Selo>{formato(s.mode)}</Selo></p>
              <p className="mt-1">{s.mode === "online"
                ? /^https:\/\//.test(s.meeting_link ?? "") ? <a className="btn-link" href={s.meeting_link} target="_blank" rel="noopener noreferrer">Entrar na chamada</a> : "O link da chamada aparecerá aqui."
                : s.location || "Endereço a confirmar com a psicóloga."}</p>
            </div>
          ))}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="card"><h3 className="mb-2">Histórico</h3>
              {antes.length ? antes.map((s) => <p key={s.id} className="border-t border-line py-2 text-sm">{quando(s.starts_at)} · {s.status === "agendada" ? "Aguardando registro" : situacaoSessao[s.status]}</p>) : <p className="hint">Ainda não há sessões registradas.</p>}
            </div>
            <div className="card"><h3 className="mb-2">Horários disponíveis</h3>
              {livres.length ? livres.map((s) => <p key={s.id} className="border-t border-line py-2 text-sm">{quando(s.starts_at)} · {formato(s.mode)}</p>) : <p className="hint">Nenhum horário livre publicado.</p>}
              <p className="hint mt-2">Para marcar, remarcar ou cancelar, fale com a psicóloga.</p>
            </div>
          </div>
        </>
      );
    }}</Espera>
  );
}

export function Documentos({ p }: P) {
  const acao = useAcao();
  const r = useDados(async () => ({
    pend: await q<any[]>(sb.rpc("pending_documents", { p_patient: p.id })),
    aceites: await q<any[]>(sb.from("consents").select("id,accepted_at,revoked_at,consent_versions(title,version,body,active)").eq("patient_id", p.id).order("accepted_at", { ascending: false })),
    emitidos: await q<any[]>(sb.from("shared_documents").select("id,kind,title,body,published_at").eq("patient_id", p.id).order("published_at", { ascending: false })),
  }), [p.id]);
  return (
    <Espera r={r}>{(d) => (
      <>
        <Titulo sobre="Documentos" titulo="Meus documentos" />
        {d.pend.map((x) => (
          <div key={x.id} className="card">
            <h3>{x.title}</h3><p className="my-1"><Selo tipo="pend">Pendente</Selo> <span className="hint">Versão {x.version}</span></p>
            <div tabIndex={0} className="my-3 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-cream p-3 text-sm">{x.body}</div>
            <Form onSubmit={async () => { if (await acao(() => q(sb.from("consents").insert({ patient_id: p.id, version_id: x.id })), "Aceite registrado.")) r.recarregar(); }}>
              <Marcar required>Li, entendi e concordo.</Marcar><button className="btn">Registrar aceite</button>
            </Form>
          </div>
        ))}
        {p.assina && <p className="hint">O contrato fica em <Link className="btn-link" href="/portal/contrato">Contrato</Link>.</p>}
        {!d.aceites.length && !d.emitidos.length && !d.pend.length && <Vazio>Nenhum documento publicado ainda.</Vazio>}
        <Sensivel>
          {d.emitidos.map((x) => (
            <details key={x.id} className="card"><summary><b>{x.title}</b> <span className="hint">· {x.kind} · {data(x.published_at)}</span></summary><p className="mt-3 whitespace-pre-wrap">{x.body}</p></details>
          ))}
          {d.aceites.map((a) => (
            <details key={a.id} className="card"><summary><b>{a.consent_versions.title}</b> {a.revoked_at ? <Selo tipo="pend">Revogado</Selo> : <Selo tipo="ok">Aceito em {dataHora(a.accepted_at)}</Selo>}</summary>
              <p className="hint mt-2">Versão {a.consent_versions.version}{a.consent_versions.active ? "" : " (substituída)"}</p><p className="mt-2 whitespace-pre-wrap">{a.consent_versions.body}</p></details>
          ))}
        </Sensivel>
      </>
    )}</Espera>
  );
}

const perguntas: Record<string, [string, string][]> = {
  titular: [["motivo", "O que fez você procurar atendimento agora?"], ["desde", "Desde quando percebe isso?"],
    ["historico", "Já fez acompanhamento psicológico ou psiquiátrico? Como foi?"], ["saude", "Há condições de saúde ou medicamentos que considera importante informar?"],
    ["rotina", "Como estão sono, alimentação, estudo ou trabalho?"], ["apoio", "Com quem você pode contar?"], ["expectativa", "O que espera do processo?"]],
  responsavel: [["motivo", "O que motivou a busca por atendimento?"], ["desenvolvimento", "Há algo importante sobre o desenvolvimento?"],
    ["escola", "Como está a vida escolar ou ocupacional?"], ["saude", "Há condições de saúde ou medicamentos relevantes?"],
    ["convivencia", "Como é a convivência em casa e com outras pessoas?"], ["historico", "Houve acompanhamentos anteriores?"], ["expectativa", "O que vocês esperam do processo?"]],
};
const Bloqueio = () => <Vazio>Para preencher, é preciso aceitar os documentos vigentes em <Link className="btn-link" href="/portal/documentos">Documentos</Link>. No caso de adolescentes, o responsável também precisa aceitar o termo dele.</Vazio>;

export function Anamnese({ p }: P) {
  const r = useDados(async () => ({
    pode: await q<boolean>(sb.rpc("can_write", { p_patient: p.id })),
    a: await q<any>(sb.from("anamneses").select("answers,status,submitted_at").eq("patient_id", p.id).maybeSingle()),
  }), [p.id]);
  const avisar = useAviso();
  const lista = perguntas[p.relacao];
  return (
    <Espera r={r}>{({ pode, a }) => (
      <>
        <Titulo sobre="Anamnese" titulo="Anamnese inicial" />
        {!pode ? <Bloqueio /> : (
          <Sensivel>
            {a?.status === "enviada" ? (
              <div className="card space-y-3"><p className="hint">Enviada em {data(a.submitted_at)}. Para corrigir algo, converse na sessão.</p>
                {lista.map(([k, t]) => <div key={k}><p className="label">{t}</p><p className="whitespace-pre-wrap">{a.answers[k] || "Não respondido"}</p></div>)}</div>
            ) : (
              <div className="card">
                <p className="mb-4">Responda o que se sentir à vontade. Assuntos delicados podem ficar para a sessão.</p>
                <Form onSubmit={async (d, _f, botao) => {
                  const enviada = botao === "enviar";
                  if (enviada && !confirm("Depois de enviar não será possível editar. Enviar?")) return;
                  const answers = Object.fromEntries(lista.map(([k]) => [k, d[k].trim()]));
                  const status = enviada ? "enviada" : "rascunho";
                  await q(a ? sb.from("anamneses").update({ answers, status }).eq("patient_id", p.id).select("status").single()
                    : sb.from("anamneses").insert({ patient_id: p.id, answers, status }));
                  avisar(enviada ? "Anamnese enviada." : "Rascunho salvo."); r.recarregar();
                }}>
                  {lista.map(([k, t]) => <Campo key={k} label={t}><textarea name={k} maxLength={2000} defaultValue={a?.answers?.[k] ?? ""} /></Campo>)}
                  <div className="flex flex-wrap gap-2"><button className="btn-ghost" value="rascunho">Salvar rascunho</button><button className="btn" value="enviar">Enviar</button></div>
                </Form>
              </div>
            )}
          </Sensivel>
        )}
      </>
    )}</Espera>
  );
}

export function ComoEstou({ p }: P) {
  const r = useDados(() => q<boolean>(sb.rpc("can_write", { p_patient: p.id })), [p.id]);
  const avisar = useAviso();
  const escala = (nome: string, rot: string[], ini: number) => <select name={nome} required><option value="">Escolha</option>{rot.map((t, i) => <option key={t} value={i + ini}>{t}</option>)}</select>;
  return (
    <Espera r={r}>{(pode) => (
      <>
        <Titulo sobre="Como estou" titulo={p.relacao === "responsavel" ? "Como você tem percebido os últimos dias" : "Como estou"} />
        {!pode ? <Bloqueio /> : (
          <div className="card max-w-xl">
            <Form onSubmit={async (d, f) => {
              await q(sb.from("checkins").insert({ patient_id: p.id, mood: +d.mood, anxiety: +d.anxiety, sleep: +d.sleep, note: d.note.trim() || null }));
              f.reset(); avisar("Registro salvo. Ele não é lido em tempo real.");
            }}>
              <Campo label="Humor">{escala("mood", ["1 · muito mal", "2 · mal", "3 · mais ou menos", "4 · bem", "5 · muito bem"], 1)}</Campo>
              <Campo label="Ansiedade (0 = nenhuma, 10 = máxima)">{escala("anxiety", ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], 0)}</Campo>
              <Campo label="Sono">{escala("sleep", ["1 · muito ruim", "2 · ruim", "3 · regular", "4 · bom", "5 · muito bom"], 1)}</Campo>
              <Campo label="Observação (opcional)"><textarea name="note" maxLength={1000} /></Campo>
              <p className="hint">Não use este campo para pedir ajuda urgente. Depois de salvo, o registro não pode ser editado.</p>
              <button className="btn">Salvar registro</button>
            </Form>
          </div>
        )}
      </>
    )}</Espera>
  );
}

function Grafico({ dados }: { dados: any[] }) {
  const x = (i: number) => 30 + (i * 290) / (dados.length - 1), y = (v: number) => 150 - (v - 1) * 32;
  return (
    <svg viewBox="0 0 340 180" className="w-full max-w-lg" role="img" aria-label="Humor ao longo do tempo; valores listados abaixo">
      {[1, 2, 3, 4, 5].map((v) => <g key={v}><line x1="30" x2="320" y1={y(v)} y2={y(v)} stroke="#dbe4ec" /><text x="10" y={y(v) + 4} fontSize="11" fill="#52677b">{v}</text></g>)}
      <polyline fill="none" stroke="#1f5f8b" strokeWidth="2.5" points={dados.map((d, i) => `${x(i)},${y(d.mood)}`).join(" ")} />
      {dados.map((d, i) => <circle key={i} cx={x(i)} cy={y(d.mood)} r="3.5" fill="#12304f" />)}
      <text x="30" y="175" fontSize="11" fill="#52677b">{data(dados[0].created_at)}</text>
      <text x="320" y="175" fontSize="11" fill="#52677b" textAnchor="end">{data(dados[dados.length - 1].created_at)}</text>
    </svg>
  );
}

export function Evolucao({ p }: P) {
  const r = useDados(async () => ({
    ck: await q<any[]>(sb.from("checkins").select("mood,anxiety,sleep,note,created_at").eq("patient_id", p.id).order("created_at", { ascending: false }).limit(30)),
    sh: await q<any[]>(sb.from("shared_evolution").select("id,title,body,session_date").eq("patient_id", p.id).order("session_date", { ascending: false })),
  }), [p.id]);
  return (
    <Espera r={r}>{({ ck, sh }) => (
      <>
        <Titulo sobre="Minha evolução" titulo="Registros e devolutivas" />
        <Sensivel>
          <div className="card"><h3 className="mb-2">Meus registros de humor</h3>
            {ck.length > 1 && <Grafico dados={[...ck].reverse()} />}
            {ck.length ? ck.slice(0, 10).map((c, i) => <p key={i} className="border-t border-line py-2 text-sm">{data(c.created_at)}: humor {c.mood}/5, ansiedade {c.anxiety}/10, sono {c.sleep}/5{c.note ? `. ${c.note}` : ""}</p>) : <p className="hint">Ainda não há registros.</p>}
            <p className="hint mt-2">São autorrelatos, não um diagnóstico nem uma medida de resultado.</p>
          </div>
          <div className="card"><h3 className="mb-2">Compartilhado pela psicóloga</h3>
            {sh.length ? sh.map((s) => <div key={s.id} className="border-t border-line py-3"><p className="font-semibold">{s.title} <span className="hint">· {data(s.session_date)}</span></p><p className="whitespace-pre-wrap">{s.body}</p></div>) : <p className="hint">Nada compartilhado até agora.</p>}
          </div>
        </Sensivel>
      </>
    )}</Espera>
  );
}

export function Privacidade({ p }: P) {
  const acao = useAcao();
  const r = useDados(async () => ({
    ac: await q<any[]>(sb.from("consents").select("id,accepted_at,revoked_at,consent_versions(title,version)").eq("patient_id", p.id).order("accepted_at", { ascending: false })),
    pd: await q<any[]>(sb.from("data_requests").select("kind,status,response,created_at").eq("patient_id", p.id).order("created_at", { ascending: false })),
  }), [p.id]);
  return (
    <Espera r={r}>{({ ac, pd }) => (
      <>
        <Titulo sobre="Privacidade" titulo="Seus dados (LGPD)" />
        <div className="card"><h3 className="mb-2">Meus aceites</h3>
          {ac.length ? ac.map((a) => (
            <p key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 text-sm">
              <span>{a.consent_versions.title} ({a.consent_versions.version}), {data(a.accepted_at)}</span>
              {a.revoked_at ? <Selo tipo="pend">Revogado</Selo> : <button type="button" className="btn-link" onClick={async () => {
                if (confirm("Revogar bloqueia novos preenchimentos. O que já foi registrado segue os prazos legais de guarda. Continuar?") && await acao(() => q(sb.rpc("revoke_consent", { p_consent: a.id })), "Aceite revogado. Avise a psicóloga.")) r.recarregar();
              }}>Revogar</button>}
            </p>
          )) : <p className="hint">Nenhum aceite registrado.</p>}
        </div>
        <div className="card"><h3 className="mb-3">Pedido sobre meus dados</h3>
          <Form onSubmit={async (d, f) => { await q(sb.from("data_requests").insert({ patient_id: p.id, kind: d.tipo, message: d.texto.trim() })); f.reset(); r.recarregar(); }}>
            <Campo label="Tipo"><select name="tipo"><option value="acesso">Acesso</option><option value="copia">Cópia do prontuário</option><option value="correcao">Correção</option><option value="eliminacao">Eliminação</option><option value="outro">Outro</option></select></Campo>
            <Campo label="Detalhes"><textarea name="texto" maxLength={1000} /></Campo>
            <button className="btn">Enviar pedido</button>
          </Form>
          {pd.map((x, i) => <p key={i} className="mt-3 border-t border-line pt-2 text-sm">{data(x.created_at)} · {x.kind} · {x.status}{x.response ? `: ${x.response}` : ""}</p>)}
        </div>
      </>
    )}</Espera>
  );
}
