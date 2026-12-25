export const FUSO = "America/Fortaleza"; // Ceará não tem horário de verão

export const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
export function centavos(t: string): number | null {
  let s = t.replace(/[^\d,.]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Math.round(parseFloat(s) * 100);
  return Number.isFinite(n) && n > 0 ? n : null;
}
const digitos = (t: string) => (t || "").replace(/\D/g, "");
export const cpfMascara = (t: string) =>
  digitos(t).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
export function cpfValido(t: string) {
  const d = digitos(t);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  return [9, 10].every((n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i);
    return ((s * 10) % 11) % 10 === +d[n];
  });
}
export async function sha256(texto: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const data = (s: string) => new Date(s.length === 10 ? s + "T12:00:00-03:00" : s).toLocaleDateString("pt-BR", { timeZone: FUSO });
export const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });
export const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
/** Data (AAAA-MM-DD) e hora (HH:MM) no fuso do consultório */
export function partes(iso: string | Date) {
  const s = new Date(iso).toLocaleString("sv-SE", { timeZone: FUSO });
  return { dia: s.slice(0, 10), hora: s.slice(11, 16) };
}
export const hoje = () => partes(new Date()).dia;
export const instante = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
export function somaDias(dia: string, n: number) {
  const d = new Date(dia + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const segundaDe = (dia: string) => somaDias(dia, -((new Date(dia + "T12:00:00Z").getUTCDay() + 6) % 7));
export const nomeDia = (dia: string, longo = false) =>
  new Date(dia + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: longo ? "long" : "short", day: "2-digit", month: "2-digit" });

export const um = <T,>(x: T | T[] | null | undefined): T | undefined => (Array.isArray(x) ? x[0] : x ?? undefined);

export const situacaoSessao: Record<string, string> = { livre: "Livre", agendada: "Agendada", realizada: "Realizada", faltou: "Falta", cancelada: "Cancelada" };
export const formato = (m: string) => (m === "online" ? "Online" : "Presencial");

export function mensagemErro(e: any): string {
  if (e?.code === "P0001") return e.message;
  if (e?.code === "23P01") return "Um dos horários se sobrepõe a outro já cadastrado. Nada foi criado.";
  if (e?.status === 429) return "Muitas tentativas. Aguarde alguns minutos.";
  if (e?.code === "invalid_credentials") return "E-mail ou senha incorretos.";
  if (e?.code === "PGRST202" || e?.code === "PGRST205" || e?.code === "42703") return "O banco ainda não foi atualizado: rode o arquivo 10_evolucao.sql no Supabase.";
  console.error(e?.code ?? e?.name);
  return "Não foi possível concluir. Confira os dados e a conexão e tente de novo.";
}
