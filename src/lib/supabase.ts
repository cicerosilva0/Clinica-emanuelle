import { createClient } from "@supabase/supabase-js";

const url: string = import.meta.env.VITE_SUPABASE_URL ?? "";
const key: string = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

function secreta(k: string) {
  if (k.startsWith("sb_secret_")) return true;
  try { return JSON.parse(atob(k.split(".")[1])).role === "service_role"; } catch { return false; }
}

export const configurado = url.startsWith("https://") && !url.includes("SEU-PROJETO") && !!key && !key.includes("SUBSTITUA") && !secreta(key);

// Lido antes de o Supabase limpar o endereço (convite, nova senha, erro do Google)
export const hashInicial = location.hash;

export const sb = createClient(configurado ? url : "https://invalido.supabase.co", configurado ? key : "sem-chave", {
  auth: { storage: window.sessionStorage, detectSessionInUrl: true, flowType: "implicit" },
});

/** Executa a consulta e lança o erro, para os formulários tratarem num só lugar. */
export async function q<T = any>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}
