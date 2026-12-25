export type PlanoCobranca = { price_cents: number; billing_cycle: string };
export type Atendimento = { starts_at: string; status: string; billable: boolean };

/** Sessões realizadas + faltas cobráveis. Plano mensal cobra o valor do mês uma vez. */
export function fechar(atend: Atendimento[], plano: PlanoCobranca | null) {
  const realizadas = atend.filter((a) => a.status === "realizada");
  const faltas = atend.filter((a) => a.status === "faltou" && a.billable);
  const qtd = realizadas.length + faltas.length;
  const total = !plano || !qtd ? 0 : plano.billing_cycle === "monthly" ? plano.price_cents : qtd * plano.price_cents;
  return { realizadas, faltas, qtd, total };
}
