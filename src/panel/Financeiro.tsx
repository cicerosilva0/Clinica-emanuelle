import { useState } from "react";
import { fechar } from "../lib/fechamento";
import { Link } from "../lib/router";
import { q, sb } from "../lib/supabase";
import { Campo, copiar, Espera, Form, Modal, Selo, Titulo, useAcao, useDados, useDiscreto, Vazio } from "../lib/ui";
import { brl, centavos, cpfMascara, cpfValido, data, hoje, instante, reais, um } from "../lib/util";
import { pacientes, type Paciente } from "./comum";

const nomeMes = (m: string) => new Date(m + "-15T12:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const proximoMes = (m: string) => { const [a, b] = m.split("-").map(Number); return b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, "0")}`; };
const Mes = ({ valor, set }: { valor: string; set: (m: string) => void }) =>
  <label className="block max-w-xs"><span className="label">Mês de referência</span><input type="month" value={valor} onChange={(e) => e.target.value && set(e.target.value)} /></label>;

type Linha = { p: Paciente; f: ReturnType<typeof fechar>; ficha: any; pago: number; plano: string };

export function Fechamento() {
  const d = useDiscreto();
  const acao = useAcao();
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const [cobrar, setCobrar] = useState<{ l: Linha; texto: string } | null>(null);
  const [pagar, setPagar] = useState<Linha | null>(null);
  const r = useDados(async () => {
    const [pac, ag, planos, fichas, contratos, pagos, cfg] = await Promise.all([
      pacientes(),
      q<any[]>(sb.from("appointments").select("patient_id,starts_at,status,billable").in("status", ["realizada", "faltou"])
        .gte("starts_at", instante(mes + "-01", "00:00").toISOString()).lt("starts_at", instante(proximoMes(mes) + "-01", "00:00").toISOString()).order("starts_at")),
      q<any[]>(sb.from("service_plans").select("*")),
      q<any[]>(sb.from("patient_identity").select("patient_id,full_name,cpf,guardian_name,guardian_cpf,plan_id")),
      q<any[]>(sb.from("contracts").select("patient_id,plan_id,price_cents,status,superseded_at").eq("status", "signed").is("superseded_at", null)),
      q<any[]>(sb.from("payments").select("patient_id,amount_cents").eq("ref_month", mes + "-01")),
      q<any>(sb.from("practice_settings").select("pix_key,pix_holder").single()),
    ]);
    const linhas: Linha[] = pac.map((p) => {
      const ficha = fichas.find((x) => x.patient_id === p.id) ?? {};
      const contrato = um<any>(contratos.filter((c) => c.patient_id === p.id));
      // o valor assinado vale mais que a tabela
      const plano = planos.find((s) => s.id === (contrato?.plan_id ?? ficha.plan_id));
      const cobranca = plano ? { billing_cycle: plano.billing_cycle, price_cents: contrato?.price_cents ?? plano.price_cents } : null;
      return { p, ficha, plano: plano?.name ?? "sem plano", f: fechar(ag.filter((a) => a.patient_id === p.id), cobranca), pago: pagos.filter((x) => x.patient_id === p.id).reduce((s, x) => s + x.amount_cents, 0) };
    }).filter((l) => l.f.qtd > 0 || l.pago > 0);
    return { linhas, cfg };
  }, [mes]);

  const datas = (l: { starts_at: string }[]) => l.map((a) => data(a.starts_at).slice(0, 5)).join(", ") || "nenhuma";
  function mensagem(l: Linha, cfg: any) {
    const nome = (l.p.faixa !== "adulto" && l.ficha.guardian_name ? l.ficha.guardian_name : l.p.nome).split(" ")[0];
    return `Olá, ${nome}! Segue o fechamento de ${nomeMes(mes)}.\n\nSessões realizadas: ${datas(l.f.realizadas)}${l.f.faltas.length ? `\nFaltas cobradas conforme o contrato: ${datas(l.f.faltas)}` : ""}\nTotal: ${brl(l.f.total)}\n\n`
      + (cfg.pix_key ? `Chave Pix: ${cfg.pix_key}${cfg.pix_holder ? ` (${cfg.pix_holder})` : ""}\n` : "") + "Qualquer dúvida, é só me chamar.";
  }

  return (
    <>
      <Titulo sobre="Financeiro" titulo="Fechamento do mês" />
      <Mes valor={mes} set={setMes} />
      <Espera r={r}>{({ linhas, cfg }) => (
        <>
          {!cfg.pix_key && <p className="alert">Cadastre sua chave Pix em <Link className="btn-link" href="/painel/planos">Planos e perfil</Link> para ela entrar na mensagem.</p>}
          <p className="card !py-3">Total previsto: <b>{d.valor(linhas.reduce((s, l) => s + l.f.total, 0))}</b> · Confirmado: <b>{d.valor(linhas.reduce((s, l) => s + l.pago, 0))}</b></p>
          {!linhas.length && <Vazio>Nenhuma sessão realizada ou falta cobrável neste mês. Marque a situação das sessões na Agenda.</Vazio>}
          {linhas.map((l) => (
            <div key={l.p.id} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3>{d.nome(l.p.nome)}</h3>
                <span><b className="text-lg">{d.valor(l.f.total)}</b> {l.pago >= l.f.total && l.pago > 0 ? <Selo tipo="ok">Pago</Selo> : l.pago ? <Selo tipo="pend">Parcial {d.valor(l.pago)}</Selo> : <Selo tipo="pend">Em aberto</Selo>}</span>
              </div>
              <p className="hint">{l.plano}</p>
              <p className="text-sm">Realizadas ({l.f.realizadas.length}): {datas(l.f.realizadas)}</p>
              <p className="text-sm">Faltas cobráveis ({l.f.faltas.length}): {datas(l.f.faltas)}</p>
              {l.plano === "sem plano" && <p className="text-sm text-danger">Sem plano definido: vincule um plano para calcular o valor.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-ghost" disabled={d.on} onClick={() => setCobrar({ l, texto: mensagem(l, cfg) })}>Mensagem de cobrança</button>
                <button type="button" className="btn" disabled={d.on} onClick={() => setPagar(l)}>Confirmar pagamento</button>
              </div>
            </div>
          ))}
        </>
      )}</Espera>
      {cobrar && (
        <Modal titulo="Mensagem de cobrança" onClose={() => setCobrar(null)}>
          <textarea aria-label="Mensagem" className="!min-h-64" value={cobrar.texto} onChange={(e) => setCobrar({ ...cobrar, texto: e.target.value })} />
          <button type="button" className="btn mt-3" onClick={() => acao(() => copiar(cobrar.texto), "Mensagem copiada.")}>Copiar</button>
        </Modal>
      )}
      {pagar && (
        <Modal titulo="Confirmar pagamento recebido" onClose={() => setPagar(null)}>
          <Form onSubmit={async (f) => {
            const v = centavos(f.valor);
            if (!v) throw { code: "P0001", message: "Informe o valor recebido." };
            if (f.cpf && !cpfValido(f.cpf)) throw { code: "P0001", message: "CPF do pagador inválido." };
            await q(sb.from("payments").insert({ patient_id: pagar.p.id, ref_month: mes + "-01", amount_cents: v, paid_on: f.dia, payer_name: f.nome.trim(), payer_cpf: f.cpf || null,
              beneficiary_name: pagar.p.nome, note: f.obs.trim() || null }));
            setPagar(null); r.recarregar();
          }}>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Valor (R$)"><input name="valor" required inputMode="decimal" defaultValue={reais(Math.max(pagar.f.total - pagar.pago, 0))} /></Campo>
              <Campo label="Data do pagamento"><input name="dia" type="date" required defaultValue={hoje()} /></Campo>
            </div>
            <Campo label={pagar.p.faixa === "adulto" ? "Pagador" : "Responsável que pagou"}><input name="nome" required minLength={2} defaultValue={(pagar.p.faixa !== "adulto" && pagar.ficha.guardian_name) || pagar.p.nome} /></Campo>
            <Campo label="CPF do pagador"><input name="cpf" inputMode="numeric" defaultValue={cpfMascara((pagar.p.faixa !== "adulto" ? pagar.ficha.guardian_cpf : pagar.ficha.cpf) ?? "")} onInput={(e) => { e.currentTarget.value = cpfMascara(e.currentTarget.value); }} /></Campo>
            <Campo label="Observação"><input name="obs" maxLength={500} /></Campo>
            <button className="btn">Confirmar</button>
          </Form>
        </Modal>
      )}
    </>
  );
}

export function Recibos() {
  const d = useDiscreto();
  const acao = useAcao();
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const r = useDados(() => q<any[]>(sb.from("payments").select("*").gte("paid_on", mes + "-01").lt("paid_on", proximoMes(mes) + "-01").order("paid_on")), [mes]);
  const linha = (x: any) => [x.payer_cpf ?? "", x.payer_name, data(x.paid_on), reais(x.amount_cents), x.beneficiary_name ?? ""].join("\t");
  return (
    <>
      <Titulo sobre="Financeiro" titulo="Recibos e Receita Saúde" />
      <p className="hint">Consolidação dos pagamentos confirmados (pela data do pagamento). A emissão é feita por você no aplicativo oficial: aqui não há envio automático.</p>
      <Mes valor={mes} set={setMes} />
      <Espera r={r}>{(l) => !l.length ? <Vazio>Nenhum pagamento confirmado neste mês. Confirme em <Link className="btn-link" href="/painel/fechamento">Fechamento do mês</Link>.</Vazio> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{l.length} pagamento(s) · <b>{d.valor(l.reduce((s, x) => s + x.amount_cents, 0))}</b> · {l.filter((x) => !x.receipt_issued_at).length} sem emissão</p>
            <button type="button" className="btn-ghost" disabled={d.on} onClick={() => acao(() => copiar("CPF\tPagador\tData\tValor\tBeneficiário\n" + l.map(linha).join("\n")), "Tabela copiada.")}>Copiar tudo</button>
          </div>
          {l.map((x) => (
            <div key={x.id} className="card">
              <div className="flex flex-wrap justify-between gap-2"><b>{d.nome(x.payer_name)} · {d.valor(x.amount_cents)}</b>{x.receipt_issued_at ? <Selo tipo="ok">Já emitido</Selo> : <Selo tipo="pend">A emitir</Selo>}</div>
              <p className="text-sm">CPF {d.texto(x.payer_cpf || "não informado")} · pago em {data(x.paid_on)}{x.beneficiary_name && x.beneficiary_name !== x.payer_name ? ` · beneficiário: ${d.nome(x.beneficiary_name)}` : ""}</p>
              <div className="mt-2 flex flex-wrap gap-3">
                <button type="button" className="btn-link" disabled={d.on} onClick={() => acao(() => copiar(linha(x)), "Linha copiada.")}>Copiar</button>
                <button type="button" className="btn-link" onClick={async () => { if (await acao(() => q(sb.from("payments").update({ receipt_issued_at: x.receipt_issued_at ? null : new Date().toISOString() }).eq("id", x.id).select("id").single()))) r.recarregar(); }}>{x.receipt_issued_at ? "Desmarcar emissão" : "Marcar como já emitido"}</button>
                {!x.receipt_issued_at && <button type="button" className="btn-link !text-danger" onClick={async () => { if (confirm("Excluir este pagamento confirmado?") && await acao(() => q(sb.from("payments").delete().eq("id", x.id).select("id").single()), "Excluído.")) r.recarregar(); }}>Excluir</button>}
              </div>
            </div>
          ))}
        </>
      )}</Espera>
    </>
  );
}
