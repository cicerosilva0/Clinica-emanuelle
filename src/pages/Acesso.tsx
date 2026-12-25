import { useEffect, useState } from "react";
import { estadoAcesso } from "../App";
import { configurado, hashInicial, q, sb } from "../lib/supabase";
import { ir, Link } from "../lib/router";
import { Campo, Form } from "../lib/ui";
import { SITE } from "../site";

type Passo = "carregando" | "entrar" | "senha" | "sem_vinculo";

export default function Acesso() {
  const [passo, set] = useState<Passo>("carregando");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");

  async function rotear() {
    const rota = await q<string>(sb.rpc("my_route"));
    estadoAcesso.retorno = false;
    if (rota === "psicologa") return ir("/painel/", true);
    if (rota === "portal") return ir("/portal/", true);
    set("sem_vinculo");
  }

  useEffect(() => {
    if (!configurado) { setMsg("Acesso ainda não disponível: faltam as variáveis públicas do Supabase."); set("entrar"); return; }
    const retorno = new URLSearchParams(hashInicial.slice(1));
    const erro = estadoAcesso.retorno ? retorno.get("error_description") : null;
    const motivo = sessionStorage.getItem("acesso_motivo");
    sessionStorage.removeItem("acesso_motivo");
    (async () => {
      const { session } = await q<{ session: any }>(sb.auth.getSession());
      if (erro) {
        estadoAcesso.retorno = false;
        setMsg(/signup/i.test(erro) ? "Esta conta Google não tem convite. Use o e-mail informado à psicóloga ou fale com ela."
          : "O link expirou ou o acesso não pôde ser concluído. Peça um novo link ou tente de novo.");
        history.replaceState(null, "", "/#acesso");
        return set("entrar");
      }
      if (motivo) setMsg(motivo);
      if (!session) { estadoAcesso.retorno = false; return set("entrar"); }
      setEmail(session.user.email ?? "");
      if (estadoAcesso.retorno && /type=(invite|recovery)/.test(hashInicial)) return set("senha");
      await rotear();
    })().catch(() => { setMsg("Não foi possível verificar o acesso. Confira a conexão."); set("entrar"); });
  }, []);

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative overflow-hidden bg-navy px-6 py-6 text-white lg:px-12 lg:py-10">
        <Link href="/" className="font-serif text-xl font-semibold">{SITE.nome}</Link>
        <div className="mt-6 max-w-sm lg:mt-28">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">Área restrita</p>
          <p className="mt-2 font-serif text-3xl leading-tight lg:text-4xl">Um lugar reservado para <span className="italic text-amber-200">continuar o cuidado</span>.</p>
          <p className="mt-4 hidden text-sm text-sky-100 lg:block">Uma única entrada para pessoas em atendimento, responsáveis e para a psicóloga. As contas são criadas por convite.</p>
        </div>
        <p className="mt-6 text-xs text-sky-200 lg:absolute lg:bottom-8">Não é canal de urgência. Em risco imediato, ligue SAMU 192. Apoio emocional: CVV 188.</p>
        <div aria-hidden="true" className="blob absolute -bottom-24 -right-20 size-72 bg-white/5" />
      </aside>

      <main className="flex items-start px-6 py-10 sm:px-12 lg:items-center lg:px-20">
        <div className="fade-in w-full max-w-sm">
          {passo === "carregando" && <p className="hint" role="status">Verificando seu acesso…</p>}
          {msg && <p className="alert mb-4" role="status">{msg}</p>}

          {passo === "entrar" && (
            <>
              <h1 className="!text-3xl">Entrar</h1>
              <Form onSubmit={async (d, _f, botao) => {
                setMsg("");
                if (botao === "esqueci") {
                  if (!d.email) return setMsg("Digite seu e-mail e clique novamente.");
                  await q(sb.auth.resetPasswordForEmail(d.email.trim(), { redirectTo: location.origin + import.meta.env.BASE_URL + "portal/" }));
                  return setMsg("Se o e-mail estiver cadastrado, você receberá um link.");
                }
                if (!d.email || !d.senha) return setMsg("Preencha o e-mail e a senha.");
                const r = await q<{ user: any }>(sb.auth.signInWithPassword({ email: d.email.trim(), password: d.senha }));
                setEmail(r.user.email);
                await rotear();
              }} className="mt-5 space-y-4">
                <Campo label="E-mail"><input name="email" type="email" autoComplete="username" disabled={!configurado} /></Campo>
                <Campo label="Senha"><input name="senha" type="password" autoComplete="current-password" disabled={!configurado} /></Campo>
                <button className="btn w-full" value="entrar" disabled={!configurado}>Entrar</button>
                <button className="btn-link" value="esqueci" formNoValidate disabled={!configurado}>Esqueci a senha</button>
              </Form>
              <div className="my-5 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />ou<span className="h-px flex-1 bg-line" /></div>
              <button type="button" className="btn-ghost w-full" disabled={!configurado} onClick={() => {
                sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + import.meta.env.BASE_URL, queryParams: { prompt: "select_account" } } });
              }}>Entrar com Google</button>
            </>
          )}

          {passo === "senha" && (
            <>
              <h1 className="!text-3xl">Defina sua senha</h1>
              <Form className="mt-5 space-y-4" onSubmit={async (d) => {
                await q(sb.auth.updateUser({ password: d.nova }));
                history.replaceState(null, "", "/#acesso");
                await rotear();
              }}>
                <Campo label="Nova senha" dica="Mínimo de 12 caracteres."><input name="nova" type="password" minLength={12} required autoComplete="new-password" /></Campo>
                <button className="btn w-full">Salvar e continuar</button>
              </Form>
            </>
          )}

          {passo === "sem_vinculo" && (
            <>
              <h1 className="!text-3xl">Acesso ainda não vinculado</h1>
              <p className="mt-3">Peça à psicóloga para vincular este e-mail ao seu atendimento:</p>
              <p className="my-3 font-semibold break-all">{email}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn" onClick={() => rotear().catch(() => setMsg("Não foi possível verificar."))}>Verificar novamente</button>
                <button type="button" className="btn-ghost" onClick={async () => { await sb.auth.signOut({ scope: "local" }); set("entrar"); }}>Sair desta conta</button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
