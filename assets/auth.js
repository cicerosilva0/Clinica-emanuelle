/* Área de Acesso. Uma única tela para paciente, responsável e psicóloga.
   IMPORTANTE: o redirecionamento por perfil é apenas experiência de uso. Quem bloqueia
   o acesso aos dados é o RLS no Supabase (e o 2º fator, aal2, para a psicóloga). */
(function () {
  // Links de convite ou de nova senha chegam aqui (Site URL): seguem para o portal.
  if (/type=(invite|recovery)/.test(location.hash)) return location.replace("portal/" + location.hash);

  var cfg = window.SITE;
  var form = document.getElementById("form-acesso");
  if (!cfg || !form) return;

  // Versão fixa: a página que recebe senhas não deve mudar de biblioteca sozinha.
  var BIBLIOTECA = "https://esm.sh/@supabase/supabase-js@2.121.0";
  // Nomes de perfil aceitos -> destino. No banco atual: psicologa, paciente, responsavel.
  var DESTINOS = { admin: "admin", psicologa: "admin", paciente: "paciente", responsavel: "paciente" };

  function el(id) { return document.getElementById("acesso-" + id); }
  var email = el("email"), senha = el("senha"), codigo = el("codigo");
  var enviar = el("enviar"), cancelar = el("cancelar"), status = el("status"), google = el("google");
  var passoGoogle = document.getElementById("passo-google");
  var passoSenha = document.getElementById("passo-senha");
  var passoCodigo = document.getElementById("passo-codigo");
  var sb = null, fator = null, destino = null, ocupado = false;

  function avisar(texto, erro) {
    status.textContent = texto;
    status.className = erro ? "erro" : "";
  }

  function carregando(sim) {
    ocupado = sim;
    enviar.disabled = cancelar.disabled = google.disabled = sim;
    enviar.textContent = sim ? "Aguarde…" : (fator ? "Verificar código" : "Entrar");
    form.setAttribute("aria-busy", sim);
  }

  function mostrarCodigo(sim) {
    passoSenha.hidden = passoGoogle.hidden = sim;
    passoCodigo.hidden = cancelar.hidden = !sim;
    codigo.value = "";
    if (!sim) fator = null;
  }

  var configurado = cfg.SUPABASE_URL.indexOf("SEU-PROJETO") < 0 &&
    cfg.SUPABASE_ANON_KEY.indexOf("SUBSTITUA") < 0 &&
    cfg.SUPABASE_ANON_KEY.indexOf("sb_secret_") !== 0;
  if (!configurado) return avisar("Acesso ainda não disponível.");
  enviar.disabled = google.disabled = false;

  async function cliente() {
    if (sb) return sb;
    var lib = await import(BIBLIOTECA);
    // Mesmo armazenamento do portal e do painel: a sessão acaba ao fechar a aba.
    sb = lib.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { storage: window.sessionStorage, detectSessionInUrl: false }
    });
    return sb;
  }

  function dados(resposta) {
    if (resposta.error) throw resposta.error;
    return resposta.data;
  }

  async function encerrar() {
    if (sb) await sb.auth.signOut({ scope: "local" }).catch(function () {});
  }

  function redirecionar() {
    avisar("Acesso confirmado. Redirecionando…");
    senha.value = codigo.value = "";
    location.assign(new URL(cfg.REDIRECT[destino], location.href).href);
  }

  async function entrar() {
    await cliente();
    var user = dados(await sb.auth.signInWithPassword({ email: email.value.trim(), password: senha.value })).user;
    var papel = user.app_metadata && user.app_metadata.role;
    if (!papel) {
      var perfil = dados(await sb.from("profiles").select("role").eq("id", user.id).maybeSingle());
      papel = perfil && perfil.role;
    }
    destino = Object.prototype.hasOwnProperty.call(DESTINOS, papel) ? DESTINOS[papel] : null;
    if (!destino) {
      await encerrar();
      senha.value = "";
      return avisar("Sua conta ainda não tem um perfil de acesso. Fale com a psicóloga.", true);
    }
    if (destino === "admin") {
      var nivel = dados(await sb.auth.mfa.getAuthenticatorAssuranceLevel());
      if (nivel.currentLevel !== "aal2" && nivel.nextLevel === "aal2") {
        var totp = dados(await sb.auth.mfa.listFactors()).totp[0];
        if (!totp) throw new Error("fator sem suporte");
        fator = totp.id;
        senha.value = "";
        mostrarCodigo(true);
        return avisar("Digite o código do seu aplicativo autenticador.");
      }
      // Sem fator cadastrado: o painel faz a inscrição no primeiro acesso.
    }
    redirecionar();
  }

  async function verificar() {
    dados(await sb.auth.mfa.challengeAndVerify({ factorId: fator, code: codigo.value.trim() }));
    redirecionar();
  }

  function mensagem(erro) {
    if (erro && erro.status === 429) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
    if (fator) return "Código inválido ou expirado. Tente o código atual.";
    if (erro && erro.code === "invalid_credentials") return "E-mail ou senha incorretos.";
    return "Não foi possível entrar agora. Verifique sua conexão e tente novamente.";
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (ocupado) return;
    if (fator) {
      if (!/^[0-9]{6}$/.test(codigo.value.trim())) return avisar("O código tem 6 dígitos.", true);
    } else if (!email.value.trim() || !email.validity.valid || !senha.value) {
      return avisar("Preencha um e-mail válido e a senha.", true);
    }
    carregando(true);
    avisar(fator ? "Verificando…" : "Entrando…");
    try {
      await (fator ? verificar() : entrar());
    } catch (erro) {
      avisar(mensagem(erro), true);
      if (!fator) await encerrar();
    }
    carregando(false);
    if (fator) codigo.focus();
  });

  google.addEventListener("click", async function () {
    if (ocupado) return;
    carregando(true);
    avisar("Abrindo o Google…");
    try {
      await cliente();
      dados(await sb.auth.signInWithOAuth({ provider: "google",
        options: { redirectTo: location.origin + "/portal/", queryParams: { prompt: "select_account" } } }));
    } catch (erro) {
      avisar("Não foi possível abrir o login do Google. Tente novamente.", true);
      carregando(false);
    }
  });

  cancelar.addEventListener("click", async function () {
    await encerrar();
    mostrarCodigo(false);
    carregando(false);
    avisar("");
    email.focus();
  });

  // Ao voltar pelo histórico do navegador, a tela recomeça limpa.
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    senha.value = "";
    mostrarCodigo(false);
    carregando(false);
    avisar("");
  });
})();
