import { useEffect, useRef, useState } from "react";
import { q, sb } from "../lib/supabase";
import { Campo, Form, Marcar, Modal, Selo, useAcao } from "../lib/ui";
import { cpfMascara, cpfValido, dataHora, sha256 } from "../lib/util";

export type Contrato = {
  id: string; patient_id: string; version: number; status: "draft" | "pending_signature" | "signed" | "voided"; rendered_text: string;
  plan_id: string | null; price_cents: number | null; price_note: string | null; extra_terms: string | null; format: string | null;
  start_date: string | null; cancellation_hours: number; superseded_at: string | null; requested_by: string | null;
  signed_at: string | null; signer_name: string | null; signer_cpf_last4: string | null; void_reason: string | null;
};
export const seloContrato = (s: Contrato["status"]) =>
  s === "signed" ? <Selo tipo="ok">Assinado</Selo> : s === "pending_signature" ? <Selo tipo="pend">Aguardando assinatura</Selo>
    : s === "voided" ? <Selo tipo="pend">Invalidado</Selo> : <Selo tipo="neutro">Rascunho</Selo>;

function rodape(c: Contrato) {
  if (c.status === "signed")
    return `Aceite eletrônico${c.signer_name ? " de " + c.signer_name : ""}${c.signer_cpf_last4 ? ` (CPF final ${c.signer_cpf_last4})` : ""}${c.signed_at ? " em " + dataHora(c.signed_at) : ""}.`;
  if (c.status === "voided") return `Contrato invalidado. ${c.void_reason ?? ""}`;
  return (c.status === "draft" ? "PRÉVIA DE RASCUNHO, sem validade. " : "") + "Assinatura por aceite eletrônico na conta autenticada.";
}

/** Imprime só a folha; no diálogo do navegador dá para salvar em PDF. */
export function imprimir(el: HTMLElement) {
  document.getElementById("impressao")?.remove();
  const area = document.createElement("div");
  area.id = "impressao";
  area.append(el.cloneNode(true));
  document.body.append(area);
  addEventListener("afterprint", () => area.remove(), { once: true });
  window.print();
}

export function Folha({ c }: { c: Contrato }) {
  const ref = useRef<HTMLElement>(null);
  const [hash, setHash] = useState("");
  useEffect(() => { sha256(c.rendered_text || "").then(setHash); }, [c.rendered_text]);
  return (
    <div className="space-y-3">
      <article ref={ref} className="sheet">
        {(c.rendered_text || "").split("\n\n").map((bloco, i) => {
          const [primeira, ...resto] = bloco.split("\n");
          if (i === 0 && primeira.startsWith("CONTRATO")) return <div key={i}><h3>{primeira}</h3><p className="text-center">{resto.join(" ")}</p></div>;
          if (/^\d+\. /.test(primeira)) return <section key={i}><h4>{primeira}</h4><p>{resto.join("\n")}</p></section>;
          return <p key={i}>{bloco}</p>;
        })}
        <footer><p>{rodape(c)}</p><p>Integridade (SHA-256): {hash}</p></footer>
      </article>
      <div className="text-center"><button type="button" className="btn-ghost" disabled={!hash} onClick={() => imprimir(ref.current!)}>
        {c.status === "draft" ? "Imprimir prévia" : "Imprimir ou salvar em PDF"}
      </button></div>
    </div>
  );
}

export function Assinatura({ c, onAssinado }: { c: Contrato; onAssinado: () => void }) {
  const [dados, set] = useState<{ nome: string; cpf: string } | null>(null);
  const acao = useAcao();
  return (
    <div className="card">
      <h3 className="mb-3">Assinar o contrato</h3>
      <Form onSubmit={(d) => { if (!cpfValido(d.cpf)) throw { code: "P0001", message: "CPF inválido. Confira os números." }; set({ nome: d.nome.trim(), cpf: d.cpf }); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Seu nome completo"><input name="nome" required minLength={5} maxLength={200} autoComplete="name" /></Campo>
          <Campo label="Seu CPF" dica="Guardamos só os 4 últimos dígitos junto da assinatura.">
            <input name="cpf" required inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" onInput={(e) => { e.currentTarget.value = cpfMascara(e.currentTarget.value); }} />
          </Campo>
        </div>
        <Marcar required>Li o contrato inteiro, entendi e aceito.</Marcar>
        <p className="hint">Aceite eletrônico, sem certificado digital ICP-Brasil. Depois de assinado, o texto não pode ser alterado.</p>
        <button className="btn">Assinar contrato</button>
      </Form>
      {dados && (
        <Modal titulo="Confirmar assinatura" onClose={() => set(null)}>
          <p className="mb-4">Você, {dados.nome}, aceita a versão {c.version} deste contrato. Ficam registrados data, hora e o código de integridade do texto.</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={async () => {
              const x = dados; set(null);
              if (await acao(async () => q(sb.rpc("sign_contract", { p_contract: c.id, p_hash: await sha256(c.rendered_text), p_name: x.nome, p_cpf: x.cpf })), "Contrato assinado.")) onAssinado();
            }}>Confirmar aceite</button>
            <button type="button" className="btn-ghost" onClick={() => set(null)}>Voltar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
