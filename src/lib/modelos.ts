import { SITE } from "../site";

export type DadosModelo = { paciente: string; responsavel: string; profissional: string; crp: string; cidade: string; data: string; hora: string };
const linha = (v: string) => v || "________________";
const fecho = (d: DadosModelo) => `\n\n${linha(d.cidade)}, ${linha(d.data)}.\n\n\n______________________________________\n${d.profissional} · Psicóloga · CRP ${linha(d.crp)}`;

export const MODELOS: { id: string; titulo: string; kind: string; texto: (d: DadosModelo) => string }[] = [
  { id: "comparecimento", titulo: "Declaração de comparecimento", kind: "declaracao", texto: (d) =>
    `DECLARAÇÃO DE COMPARECIMENTO\n\nDeclaro, para os devidos fins, que ${linha(d.paciente)} compareceu a atendimento psicológico em ${linha(d.data)}, no horário das ${linha(d.hora)}.\n\nEsta declaração não informa o motivo do atendimento, em respeito ao sigilo profissional.` + fecho(d) },
  { id: "online", titulo: "Termo do atendimento online", kind: "orientacao", texto: (d) =>
    `TERMO DE CIÊNCIA DO ATENDIMENTO ONLINE\n\nEu, ${linha(d.responsavel || d.paciente)}, estou ciente de que o atendimento psicológico mediado por tecnologia (Resolução CFP nº 09/2024):\n\n1. exige local reservado, conexão adequada e, de preferência, fones de ouvido;\n2. não é gravado sem consentimento expresso das duas partes;\n3. pode ser interrompido por falha técnica, combinando-se a reposição;\n4. pode ser considerado inadequado pela psicóloga, que orientará o atendimento presencial ou o encaminhamento;\n5. não substitui serviços de urgência (SAMU 192, pronto atendimento, CVV 188).\n\nAssinatura: ______________________________` + fecho(d) },
  { id: "autorizacao", titulo: "Autorização dos responsáveis", kind: "orientacao", texto: (d) =>
    `AUTORIZAÇÃO PARA ATENDIMENTO PSICOLÓGICO DE CRIANÇA OU ADOLESCENTE\n\nEu, ${linha(d.responsavel)}, responsável legal por ${linha(d.paciente)}, autorizo o atendimento psicológico realizado por ${d.profissional}, CRP ${linha(d.crp)}.\n\nEstou ciente de que os responsáveis recebem o estritamente essencial para promover medidas em benefício de quem é atendido, preservado o sigilo, conforme o Código de Ética Profissional do Psicólogo.\n\nAssinatura do responsável: ______________________________\nCPF: ____________________` + fecho(d) },
];
export const profissionalPadrao = SITE.nome;
