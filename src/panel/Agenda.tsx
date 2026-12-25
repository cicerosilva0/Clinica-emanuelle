import { useState } from "react";
import { q, sb } from "../lib/supabase";
import { Campo, copiar, Espera, Form, Marcar, Modal, Opcoes, Titulo, useAcao, useAviso, useDados, useDiscreto } from "../lib/ui";
import { formato, hoje, instante, nomeDia, partes, segundaDe, situacaoSessao, somaDias } from "../lib/util";
import { pacientes, type Paciente } from "./comum";

type Horario = { id?: string; starts_at?: string; duration_min?: number; mode?: string; patient_id?: string | null; status?: string;
  meeting_link?: string | null; location?: string | null; series_id?: string | null; repeat_weeks?: number | null; billable?: boolean };

export default function Agenda() {
  const d = useDiscreto();
  const [semana, setSemana] = useState(() => segundaDe(hoje()));
  const [edit, setEdit] = useState<Horario | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const acao = useAcao();
  const r = useDados(async () => ({
    pac: await pacientes(),
    ag: await q<Horario[]>(sb.from("appointments").select("*").gte("starts_at", instante(semana, "00:00").toISOString()).lt("starts_at", instante(somaDias(semana, 7), "00:00").toISOString()).order("starts_at")),
  }), [semana]);

  async function disponibilidade() {
    await acao(async () => {
      const livres = await q<Horario[]>(sb.from("appointments").select("starts_at,mode").eq("status", "livre").gt("starts_at", new Date().toISOString()).lt("starts_at", instante(somaDias(hoje(), 15), "00:00").toISOString()).order("starts_at"));
      const dias: Record<string, string[]> = {};
      livres.forEach((s) => { const p = partes(s.starts_at!); (dias[p.dia] ??= []).push(`${p.hora} (${formato(s.mode!).toLowerCase()})`); });
      setMsg(livres.length ? "Olá! Estes são os horários disponíveis:\n\n" + Object.entries(dias).map(([dia, h]) => `• ${nomeDia(dia, true)}: ${h.join(", ")}`).join("\n") + "\n\nQual fica melhor para você?" : "No momento não há horários livres nos próximos 14 dias.");
    });
  }

  return (
    <>
      <Titulo sobre="Agenda" titulo={`Semana de ${nomeDia(semana)}`}>
        <button type="button" className="btn" onClick={() => setEdit({})}>Novo horário</button>
        <button type="button" className="btn-ghost" onClick={disponibilidade}>Mensagem de disponibilidade</button>
      </Titulo>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={() => setSemana(somaDias(semana, -7))}>← Anterior</button>
        <button type="button" className="btn-ghost" onClick={() => setSemana(segundaDe(hoje()))}>Hoje</button>
        <button type="button" className="btn-ghost" onClick={() => setSemana(somaDias(semana, 7))}>Próxima →</button>
      </div>
      <Espera r={r}>{({ pac, ag }) => (
        <>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
            {Array.from({ length: 7 }, (_, i) => somaDias(semana, i)).map((dia) => {
              const doDia = ag.filter((s) => partes(s.starts_at!).dia === dia);
              return (
                <section key={dia} className={`rounded-xl border p-2 ${dia === hoje() ? "border-brand bg-mist/50" : "border-line bg-white"}`}>
                  <h4 className="mb-2 px-1 !text-base capitalize">{nomeDia(dia)}</h4>
                  <div className="space-y-1.5">
                    {doDia.map((s) => {
                      const livre = s.status === "livre", quem = pac.find((p) => p.id === s.patient_id);
                      return (
                        <button key={s.id} type="button" onClick={() => setEdit(s)} className={`block w-full rounded-lg border px-2 py-1.5 text-left text-xs hover:shadow ${livre ? "border-dashed border-ok bg-emerald-50 text-ok" : s.status === "cancelada" ? "border-line text-muted line-through" : "border-line bg-white"}`}>
                          <b className="text-sm">{partes(s.starts_at!).hora}</b> · {formato(s.mode!)}{s.repeat_weeks ? (s.repeat_weeks === 2 ? " · quinz." : " · sem.") : ""}
                          <span className="block truncate">{livre ? "Livre" : quem ? d.nome(quem.nome) : "Paciente"}</span>
                          {!livre && s.status !== "agendada" && <span className="block text-muted">{situacaoSessao[s.status!]}</span>}
                        </button>
                      );
                    })}
                    {!doDia.length && <p className="px-1 text-xs text-muted">—</p>}
                  </div>
                </section>
              );
            })}
          </div>
          {edit && <Editor h={edit} pac={pac} semana={semana} onClose={() => setEdit(null)} onSalvo={() => { setEdit(null); r.recarregar(); }} />}
        </>
      )}</Espera>
      {msg !== null && (
        <Modal titulo="Mensagem pronta" onClose={() => setMsg(null)}>
          <textarea aria-label="Mensagem de disponibilidade" className="!min-h-56" value={msg} onChange={(e) => setMsg(e.target.value)} />
          <button type="button" className="btn mt-3" onClick={() => acao(() => copiar(msg), "Mensagem copiada.")}>Copiar</button>
        </Modal>
      )}
    </>
  );
}

function Editor({ h, pac, semana, onClose, onSalvo }: { h: Horario; pac: Paciente[]; semana: string; onClose: () => void; onSalvo: () => void }) {
  const d = useDiscreto();
  const acao = useAcao();
  const aviso = useAviso();
  const t = h.starts_at ? partes(h.starts_at) : { dia: semana < hoje() ? hoje() : semana, hora: "" };
  const [paciente, setPaciente] = useState(h.patient_id ?? "");
  const [modo, setModo] = useState(h.mode ?? "presencial");
  const [rep, setRep] = useState("0");
  return (
    <Modal titulo={h.id ? "Editar horário" : "Novo horário"} onClose={onClose}>
      <Form onSubmit={async (f) => {
        const linha = {
          starts_at: instante(f.dia, f.hora).toISOString(), duration_min: +f.min, mode: modo, patient_id: paciente || null,
          status: paciente ? f.situacao || "agendada" : "livre", billable: paciente && f.situacao === "faltou" ? f.cobrar === "on" : true,
          meeting_link: paciente && modo === "online" ? f.link?.trim() || null : null, location: modo === "presencial" ? f.local?.trim() || null : null,
        };
        if (!h.id) {
          const n = rep === "0" ? 1 : +f.vezes;
          const serie = n > 1 ? crypto.randomUUID() : null;
          await q(sb.from("appointments").insert(Array.from({ length: n }, (_, i) => ({ ...linha, series_id: serie, repeat_weeks: serie ? +rep : null,
            starts_at: instante(somaDias(f.dia, i * 7 * (+rep || 0)), f.hora).toISOString() }))));
          aviso(n > 1 ? `${n} horários criados.` : "Horário criado.");
        } else {
          await q(sb.from("appointments").update(linha).eq("id", h.id).select("id").single());
          if (f.serie === "on") {
            // aplica paciente e formato às próximas ocorrências, sem mexer nas datas
            await q(sb.from("appointments").update({ patient_id: linha.patient_id, status: paciente ? "agendada" : "livre", mode: linha.mode, duration_min: linha.duration_min, meeting_link: linha.meeting_link, location: linha.location })
              .eq("series_id", h.series_id!).gt("starts_at", h.starts_at!).in("status", ["livre", "agendada"]));
          }
          aviso("Horário atualizado.");
        }
        onSalvo();
      }}>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Data"><input name="dia" type="date" required defaultValue={t.dia} /></Campo>
          <Campo label="Início"><input name="hora" type="time" required defaultValue={t.hora} /></Campo>
          <Campo label="Minutos"><input name="min" type="number" min={10} max={240} required defaultValue={h.duration_min ?? 50} /></Campo>
          <Campo label="Formato"><select value={modo} onChange={(e) => setModo(e.target.value)}><option value="presencial">Presencial</option><option value="online">Online</option></select></Campo>
        </div>
        <Campo label="Paciente"><select value={paciente} onChange={(e) => setPaciente(e.target.value)}><option value="">Livre (disponível)</option>
          {pac.filter((p) => p.situacao === "ativo" || p.id === h.patient_id).map((p) => <option key={p.id} value={p.id}>{p.codigo} · {d.nome(p.nome)}</option>)}</select></Campo>
        {paciente && <Campo label="Situação"><select name="situacao" defaultValue={h.status === "livre" ? "agendada" : h.status}><Opcoes itens={["agendada", "realizada", "faltou", "cancelada"].map((k) => [k, situacaoSessao[k]])} /></select></Campo>}
        {paciente && <Marcar name="cobrar" defaultChecked={h.billable ?? true}>Se for falta: cobrar no fechamento do mês</Marcar>}
        {modo === "online" && paciente && <Campo label="Link da chamada"><input name="link" type="url" pattern="https://.*" maxLength={500} placeholder="https://" defaultValue={h.meeting_link ?? ""} /></Campo>}
        {modo === "presencial" && <Campo label="Endereço ou sala"><input name="local" maxLength={200} defaultValue={h.location ?? ""} /></Campo>}
        {!h.id && (
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Repetição"><select value={rep} onChange={(e) => setRep(e.target.value)}><option value="0">Não repetir</option><option value="1">Toda semana</option><option value="2">A cada 15 dias</option></select></Campo>
            {rep !== "0" && <Campo label="Ocorrências"><input name="vezes" type="number" min={2} max={26} defaultValue={8} required /></Campo>}
          </div>
        )}
        {h.id && h.series_id && <Marcar name="serie">Aplicar paciente e formato às próximas ocorrências desta série</Marcar>}
        <div className="flex flex-wrap gap-2">
          <button className="btn">Salvar</button>
          {h.id && h.status === "livre" && <button type="button" className="btn-ghost" onClick={async () => { if (confirm("Apagar este horário livre?") && await acao(() => q(sb.from("appointments").delete().eq("id", h.id!).select("id").single()), "Apagado.")) onSalvo(); }}>Apagar</button>}
          {h.id && h.series_id && <button type="button" className="btn-ghost" onClick={async () => { if (confirm("Apagar as ocorrências LIVRES desta série a partir desta data?") && await acao(() => q(sb.from("appointments").delete().eq("series_id", h.series_id!).eq("status", "livre").gte("starts_at", h.starts_at!)), "Horários livres da série apagados.")) onSalvo(); }}>Apagar livres da série</button>}
        </div>
      </Form>
    </Modal>
  );
}
