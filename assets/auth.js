/* Entrada única (/#acesso). Quem decide o destino é o banco (função my_route) e quem
   protege os dados é o RLS, com 2º fator (aal2) para a psicóloga. */
(function () {
  // Links de convite ou de nova senha chegam aqui (Site URL): seguem para o portal.
  if (/type=(invite|recovery)/.test(location.hash)) return location.replace("/portal/" + location.hash);

  var cfg = window.SITE;
  var form = document.getElementById("form-acesso");
  if (!cfg || !form) return;

  var BIBLIOTECA = "portal/assets/supabase-2.121.0.js?v=20261223b";
  var DESTINOS = { psicologa: cfg.REDIRECT.admin, portal: cfg.REDIRECT.paciente };

  function el(id) { return document.getElementById("acesso-" + id); }
  var email = el("email"), senha = el("senha"), enviar = el("enviar"), esqueci = el("esqueci"),
      google = el("google"), continuar = el("continuar"), sair = el("sair"), status = el("status");
  var passoEntrar = document.getElementById("passo-entrar");
  var passoConta = document.getElementById("passo-conta");
  var sb = null, rota = null, ocupado = false;

  function avisar(texto, erro) {
    status.textContent = texto || "";
    status.className = erro ? "erro" : "";
  }
  function carregando(sim) {
    ocupado = sim;
    enviar.disabled = esqueci.disabled = google.disabled = continuar.disabled = sair.disabled = sim;
    form.setAttribute("aria-busy", sim);
  }
  function irParaSecao() {
    history.replaceState(null, "", location.pathname + "#acesso");
    document.getElementById("acesso").scrollIntoView();
  }

  var configurado = cfg.SUPABASE_URL.indexOf("SEU-PROJETO") < 0 &&
    cfg.SUPABASE_ANON_KEY.indexOf("SUBSTITUA") < 0 &&
    cfg.SUPABASE_ANON_KEY.indexOf("sb_secret_") !== 0;
  if (!configurado) return avisar("Acesso ainda não disponível.");
  enviar.disabled = esqueci.disabled = google.disabled = false;

  function carregarBiblioteca() {
    return new Promise(function (ok, falha) {
      if (window.supabase) return ok();
      var s = document.createElement("script");
      s.src = BIBLIOTECA;
      s.onload = function () { ok(); };
      s.onerror = function () { s.remove(); falha(new Error("biblioteca")); };
      document.head.appendChild(s);
    });
  }
  async function cliente() {
    if (sb) return sb;
    await carregarBiblioteca();
    // Mesmo armazenamento do portal e do painel: a sessão acaba ao fechar a aba.
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { storage: window.sessionStorage, detectSessionInUrl: true, flowType: "implicit" }
    });
    return sb;
  }
  function dados(resposta) {
    if (resposta.error) throw resposta.error;
    return resposta.data;
  }

  function mostrarEntrada() {
    rota = null;
    passoConta.hidden = true;
    passoEntrar.hidden = false;
  }
  function mostrarConta(usuario) {
    var vinculado = !!DESTINOS[rota];
    el("conta-titulo").textContent = vinculado ? "Você já entrou" : "Acesso ainda não vinculado";
    el("conta-texto").textContent = vinculado ? "Conta conectada nesta aba:"
      : "Peça à psicóloga para vincular este e-mail ao seu atendimento:";
    el("conta-email").textContent = usuario.email || "";
    continuar.textContent = vinculado ? "Continuar" : "Verificar novamente";
    passoEntrar.hidden = true;
    passoConta.hidden = false;
  }
  // automatico: acabou de entrar, então segue direto para a área dele.
  async function rotear(usuario, automatico) {
    await cliente();
    rota = dados(await sb.rpc("my_route"));
    senha.value = "";
    if (automatico && DESTINOS[rota]) {
      avisar("Acesso confirmado. Redirecionando…");
      return location.assign(new URL(DESTINOS[rota], location.origin + "/").href);
    }
    mostrarConta(usuario);
    avisar("");
  }

  async function executar(fn, texto) {
    if (ocupado) return;
    carregando(true);
    avisar(texto);
    try {
      await fn();
    } catch (erro) {
      avisar(mensagem(erro), true);
    }
    carregando(false);
  }
  function mensagem(erro) {
    if (erro && erro.status === 429) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
    if (erro && erro.code === "invalid_credentials") return "E-mail ou senha incorretos.";
    return "Não foi possível concluir agora. Verifique sua conexão e tente novamente.";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!email.value.trim() || !email.validity.valid || !senha.value) return avisar("Preencha um e-mail válido e a senha.", true);
    executar(async function () {
      await cliente();
      var r = dados(await sb.auth.signInWithPassword({ email: email.value.trim(), password: senha.value }));
      await rotear(r.user, true);
    }, "Entrando…");
  });

  esqueci.addEventListener("click", function () {
    if (!email.value.trim() || !email.validity.valid) return avisar("Digite seu e-mail e clique novamente.", true);
    executar(async function () {
      await cliente();
      dados(await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + "/portal/" }));
      avisar("Se o e-mail estiver cadastrado, você receberá um link.");
    }, "Enviando…");
  });

  google.addEventListener("click", function () {
    executar(async function () {
      await cliente();
      dados(await sb.auth.signInWithOAuth({ provider: "google",
        options: { redirectTo: location.origin + "/", queryParams: { prompt: "select_account" } } }));
    }, "Abrindo o Google…");
  });

  continuar.addEventListener("click", function () {
    executar(async function () {
      await cliente();
      var sessao = dados(await sb.auth.getSession()).session;
      if (!sessao) { mostrarEntrada(); return avisar("Sua sessão terminou. Entre novamente."); }
      await rotear(sessao.user, true);
    }, "Verificando…");
  });

  sair.addEventListener("click", function () {
    executar(async function () {
      await cliente();
      await sb.auth.signOut({ scope: "local" });
      mostrarEntrada();
      avisar("");
    }, "Saindo…");
  });

  // Volta do Google, sessão já aberta nesta aba ou aviso deixado pelo portal ou painel.
  (function () {
    var retorno = new URLSearchParams(location.hash.slice(1));
    var erro = retorno.get("error_description");
    var voltou = retorno.has("access_token");
    var motivo = window.sessionStorage.getItem("acesso_motivo");
    window.sessionStorage.removeItem("acesso_motivo");
    if (erro) {
      irParaSecao();
      return avisar(/signup/i.test(erro)
        ? "Esta conta Google não tem convite. Use o e-mail informado à psicóloga ou fale com ela."
        : "Não foi possível entrar com o Google. Tente novamente.", true);
    }
    var ref = cfg.SUPABASE_URL.replace(/^https?:\/\//, "").split(".")[0];
    if (!voltou && !window.sessionStorage.getItem("sb-" + ref + "-auth-token")) return avisar(motivo);
    executar(async function () {
      await cliente();
      var sessao = dados(await sb.auth.getSession()).session;
      if (voltou) irParaSecao();
      if (!sessao) return avisar(voltou ? "Não foi possível entrar. Tente novamente." : motivo, voltou);
      await rotear(sessao.user, voltou);
    }, "Verificando seu acesso…");
  })();

  // Ao voltar pelo histórico do navegador, a tela recomeça limpa.
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) location.reload();
  });
})();
