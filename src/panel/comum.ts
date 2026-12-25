import { q, sb } from "../lib/supabase";
import { um } from "../lib/util";

export type Paciente = { id: string; codigo: string; faixa: string; situacao: string; nome: string };
export async function pacientes(): Promise<Paciente[]> {
  const l = await q<any[]>(sb.from("patients").select("id,code,age_group,status,patient_identity(full_name)").order("created_at"));
  return l.map((p) => ({ id: p.id, codigo: p.code, faixa: p.age_group, situacao: p.status, nome: um<any>(p.patient_identity)?.full_name ?? "" }));
}
export const faixas: [string, string][] = [["adulto", "Adulto"], ["adolescente", "Adolescente"], ["crianca", "Criança"]];
