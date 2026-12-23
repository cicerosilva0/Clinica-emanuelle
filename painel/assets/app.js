(function () {
  var tela = document.getElementById("tela"), aviso = document.getElementById("aviso"),
      btSair = document.getElementById("sair");
  var cfg = window.PORTAL, configurado = !/SEU-PROJETO/.test(cfg.url) && !/SUBSTITUA/.test(cfg.key);
  var api = configurado ? window.dadosSupabase(cfg) : null;
  var pac = null, aba = "identificacao", nomes = false, dentro = false, relogio;
  var nomesAgenda = true, semana = 0, filtroAgenda = "todos";

  // Todo conteúdo entra como texto (nunca innerHTML), o que evita injeção de código
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    });
    [].slice.call(arguments, 2).flat(Infinity).forEach(function (c) {
      if (c != null && c !== false) el.append(c);
    });
    return el;
  }
  function mostrar() { tela.replaceChildren.apply(tela, [].slice.call(arguments).filter(Boolean)); }
  function dizer(t) { aviso.textContent = t || ""; aviso.hidden = !t; if (t) aviso.scrollIntoView({ block: "nearest" }); }
  async function tentar(fn, sucesso) {
    dizer("");
    try { await fn(); if (sucesso) dizer(sucesso); }
    catch (e) { console.error(e.code || e.name); dizer(e.code === "23P01" ? "Esse horário se sobrepõe a outro já cadastrado." : "Não foi possível concluir. Confira os dados e a conexão e tente de novo."); }
  }
  function data(s) { return new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("pt-BR"); }
  var FUSO = "America/Fortaleza";
  function quando(s) { return new Date(s).toLocaleString("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
  function selo(t, tipo) { return h("span", { class: "selo " + (tipo || "") }, t); }
  var situacoes = { agendada: "Agendada", realizada: "Realizada", faltou: "Falta registrada", cancelada: "Cancelada", livre: "Livre" };
  function formato(m) { return m === "online" ? "Online" : "Presencial"; }
  function campo(rotulo, el) { el.id = el.id || el.name; return [h("label", { for: el.id }, rotulo), el]; }
  function botao(t, extra) { return h("button", Object.assign({ class: "btn", type: "submit" }, extra), t); }
  function form(enviar) {
    var f = h("form", { class: "caixa" });
    f.append.apply(f, [].slice.call(arguments, 1).flat(Infinity).filter(Boolean));
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var b = e.submitter; if (b) b.disabled = true;
      Promise.resolve(enviar(new FormData(f), b)).finally(function () { if (b) b.disabled = false; });
    });
    return f;
  }

  function area(nome, max, obrigatorio) { return h("textarea", { name: nome, maxlength: max, required: obrigatorio !== false }); }
  function entrada(nome, tipo, extra) { return h("input", Object.assign({ name: nome, type: tipo || "text" }, extra)); }
  function lista(nome, opcoes, atual) {
    return h("select", { name: nome }, opcoes.map(function (o) { return h("option", { value: o[0], selected: o[0] === atual }, o[1]); }));
  }
  function caixa() { return h("div", { class: "caixa" }, [].slice.call(arguments)); }
  function claro(t, fn) { return h("button", { type: "button", class: "btn claro", onclick: fn }, t); }
  var faixas = [["adulto", "Adulto"], ["adolescente", "Adolescente"], ["crianca", "Criança"]];

  // ---------- Entrada e 2º fator ----------
  function telaConfig() {
    mostrar(caixa(h("h2", {}, "Painel ainda não configurado"), h("p", {}, "Preencha assets/config.js."),
      h("button", { class: "btn", type: "button", onclick: function () { api = window.dadosDemo(); telaLogin(); } }, "Ver demonstração")));
  }
  // A entrada é única, na página inicial. A tela local existe só na demonstração.
  function irParaAcesso(motivo) {
    if (motivo) window.sessionStorage.setItem("acesso_motivo", motivo);
    location.replace("/#acesso");
  }
  function telaLogin() {
    btSair.hidden = true;
    if (!api.demo) return irParaAcesso();
    mostrar(form(function (d) { return tentar(async function () { await api.entrar(d.get("email"), d.get("senha")); await abrir(); }); },
      h("h2", {}, "Entrar"), api.demo ? h("p", { class: "msg" }, "Demonstração: qualquer e-mail, senha e código de 6 dígitos.") : null,
      campo("E-mail", entrada("email", "email", { required: true, autocomplete: "username" })),
      campo("Senha", entrada("senha", "password", { required: true, autocomplete: "current-password" })),
      h("p", {}), botao("Continuar"),
      api.entrarGoogle ? claro("Entrar com Google", function () { tentar(api.entrarGoogle); }) : null,
      h("p", { class: "meta" }, "Com qualquer forma de entrada, o painel só abre para o perfil da psicóloga com o código 2FA."),
      h("p", {}, h("a", { href: "/" }, "← Voltar ao início"))));
  }
  function telaSenha() {
    mostrar(form(function (d) { return tentar(async function () {
        await api.novaSenha(d.get("nova")); api.precisaSenha = false; history.replaceState(null, "", location.pathname); await abrir(); }); },
      h("h2", {}, "Defina sua senha"),
      campo("Nova senha (mínimo de 12 caracteres)", entrada("nova", "password", { minlength: 12, required: true, autocomplete: "new-password" })),
      h("p", {}), botao("Salvar")));
  }
  async function telaMfa() {
    var f = await api.fatores(), id, novo = null;
    if (f.totp.length) id = f.totp[0].id;
    else { novo = await api.inscrever(); id = novo.id; }
    btSair.hidden = false;
    mostrar(form(function (d) { return tentar(async function () {
        try { await api.verificar(id, d.get("codigo")); }
        catch (e) { return dizer("Código não aceito. Use o código atual da entrada mais recente do autenticador."); }
        await abrir(); }); },
      h("h2", {}, "Verificação em duas etapas"),
      novo ? [h("p", {}, "Leia o código com um aplicativo autenticador. Guarde o acesso a ele: sem o 2º fator o painel não abre."),
        h("p", { class: "alerta" }, "Se já tentou antes, apague as entradas antigas deste painel no aplicativo. Não recarregue esta página antes de confirmar: um novo QR code invalida o anterior."),
        h("img", { class: "qr", src: novo.totp.qr_code, alt: "QR code do autenticador" }),
        h("p", { class: "meta" }, "Ou digite a chave: ", h("code", {}, novo.totp.secret))] : null,
      campo("Código de 6 dígitos", entrada("codigo", "text", { inputmode: "numeric", pattern: "[0-9]{6}", maxlength: 6, required: true, autocomplete: "one-time-code" })),
      h("p", {}), botao("Verificar"),
      h("p", {}, h("a", { href: "/" }, "← Voltar ao início"))));
  }
  async function abrir() {
    // Quem decide o destino é o banco.
    var rota = await api.rota();
    if (rota === "portal") return location.replace("/portal/");
    if (rota !== "psicologa") return irParaAcesso();
    btSair.hidden = false;
    if (await api.nivel() !== "aal2") return telaMfa();
    dentro = true; renovar(); await telaLista();
  }
  async function sair(motivo) {
    clearTimeout(relogio); dentro = false; pac = null; nomes = false; mostrar();
    await api.sair(); if (!api.demo) return irParaAcesso(motivo); telaLogin(); dizer(motivo);
  }
  btSair.addEventListener("click", function () { sair(""); });
  function renovar() {
    if (!dentro) return;
    clearTimeout(relogio);
    relogio = setTimeout(function () { sair("Sessão encerrada por inatividade."); }, 10 * 60000);
  }
  ["click", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, renovar); });

  // ---------- Lista ----------
  async function telaLista() {
    pac = null;
    var todos = await api.pacientes(), corpo = h("tbody", {});
    var sit = {}; (await api.situacaoDocumentos()).forEach(function (x) { sit[x.patient_id] = x; });
    var prox = await api.proximo();
    var filtro = lista("docs", [["", "Todos os documentos"], ["assinado", "Assinados"], ["pendente", "Pendentes"], ["aguardando_responsavel", "Aguardando responsável"], ["sem_contrato", "Sem contrato"]]);
    filtro.setAttribute("aria-label", "Filtrar por documentos"); filtro.addEventListener("change", filtrar);
    function situacaoDe(p) { return (sit[p.id] || {}).status || "sem_contrato"; }
    var busca = h("input", { type: "search", "aria-label": "Buscar por código ou nome", placeholder: "Buscar por código ou nome", oninput: filtrar });
    function filtrar() {
      var q = busca.value.toLowerCase();
      corpo.replaceChildren.apply(corpo, todos.filter(function (p) { return (p.codigo + " " + p.nome).toLowerCase().includes(q) && (!filtro.value || situacaoDe(p) === filtro.value); }).map(function (p) {
        return h("tr", {}, h("td", {}, h("button", { type: "button", class: "btn claro", onclick: function () { pac = p; aba = "identificacao"; dizer(""); tentar(desenhar); } }, p.codigo)),
          h("td", {}, nomes ? p.nome : "••••••"), h("td", {}, p.faixa + " · " + p.situacao), h("td", {}, seloDoc(situacaoDe(p))));
      }));
    }
    filtrar();
    mostrar(menuGeral("pacientes"), cartaoProximo(prox, todos, nomes), caixa(h("h2", {}, "Pacientes"), busca, filtro,
        h("p", {}, claro(nomes ? "Ocultar nomes" : "Mostrar nomes", function () { nomes = !nomes; tentar(telaLista); })),
        h("table", {}, h("thead", {}, h("tr", {}, ["Código", "Nome", "Faixa e situação", "Documentos"].map(function (t) { return h("th", { scope: "col" }, t); }))), corpo)),
      form(function (d) { return tentar(async function () {
          await api.criarPaciente(d.get("nome").trim(), d.get("faixa"), d.get("nascimento") || null); await telaLista(); }, "Paciente cadastrado."); },
        h("h3", {}, "Novo paciente"), campo("Nome completo", entrada("nome", "text", { required: true, maxlength: 200 })),
        campo("Faixa", lista("faixa", faixas)), campo("Nascimento", entrada("nascimento", "date")), h("p", {}), botao("Cadastrar")));
  }

  function menuGeral(atual) {
    return h("nav", { class: "abas", "aria-label": "Áreas do painel" }, [["pacientes", "Pacientes", telaLista], ["agenda", "Agenda", telaAgenda], ["termos", "Documentos e termos", telaTermos]].map(function (i) {
      return h("button", { type: "button", "aria-current": i[0] === atual ? "page" : false, onclick: function () { dizer(""); tentar(i[2]); } }, i[1]);
    }));
  }
  var rotulosDoc = { assinado: ["Assinados", "ok"], pendente: ["Pendentes", "pend"], aguardando_responsavel: ["Aguardando responsável", "pend"], sem_contrato: ["Sem contrato", ""] };
  function seloDoc(s) { return selo(rotulosDoc[s][0], rotulosDoc[s][1]); }
  function nomeDe(pacientes, id, comNome) {
    var p = pacientes.filter(function (x) { return x.id === id; })[0];
    return p ? p.codigo + (comNome ? " · " + p.nome : "") : "Paciente";
  }
  function cartaoProximo(s, pacientes, comNome) {
    return caixa(h("h3", {}, "Próximo atendimento"), s
      ? h("p", {}, h("strong", {}, quando(s.starts_at)), " · " + nomeDe(pacientes, s.patient_id, comNome) + " ", selo(formato(s.mode)))
      : h("p", {}, "Nenhuma sessão agendada."));
  }

  // ---------- Agenda ----------
  function partes(iso) { // data e hora no fuso do consultório
    var s = new Date(iso).toLocaleString("sv-SE", { timeZone: FUSO });
    return { dia: s.slice(0, 10), hora: s.slice(11, 16) };
  }
  function instante(dia, hora) { return new Date(dia + "T" + hora + ":00-03:00"); } // Ceará não tem horário de verão
  function camposHorario(x, pacientes, pre) {
    var t = x.starts_at ? partes(x.starts_at) : { dia: partes(new Date().toISOString()).dia, hora: "" };
    function c(rotulo, nome, el) { el.id = pre + nome; return h("div", {}, h("label", { for: el.id }, rotulo), el); }
    return h("div", { class: "grupo" },
      c("Data", "dia", entrada("dia", "date", { value: t.dia, required: true })),
      c("Início", "hora", entrada("hora", "time", { value: t.hora, required: true })),
      c("Minutos", "min", entrada("min", "number", { value: x.duration_min || 50, min: 10, max: 240, required: true })),
      c("Formato", "modo", lista("modo", [["presencial", "Presencial"], ["online", "Online"]], x.mode || "presencial")),
      c("Paciente", "paciente", lista("paciente", [["", "Livre (disponível)"]].concat(pacientes.filter(function (p) { return p.situacao === "ativo" || p.id === x.patient_id; })
        .map(function (p) { return [p.id, p.codigo + (nomesAgenda ? " · " + p.nome : "")]; })), x.patient_id || "")),
      c("Situação (com paciente)", "situacao", lista("situacao", ["agendada", "realizada", "faltou", "cancelada"].map(function (k) { return [k, situacoes[k]]; }), x.status === "livre" ? "agendada" : x.status)),
      c("Link da chamada (online)", "link", entrada("link", "url", { value: x.meeting_link || "", placeholder: "https://", maxlength: 500, pattern: "https://.*" })),
      c("Endereço ou sala (presencial)", "local", entrada("local", "text", { value: x.location || "", maxlength: 200 })));
  }
  function lerHorario(d) {
    var p = d.get("paciente") || null, modo = d.get("modo");
    return { starts_at: instante(d.get("dia"), d.get("hora")).toISOString(), duration_min: +d.get("min"), mode: modo,
      patient_id: p, status: p ? d.get("situacao") : "livre",
      meeting_link: p && modo === "online" ? d.get("link").trim() || null : null,
      location: modo === "presencial" ? d.get("local").trim() || null : null };
  }
  async function telaAgenda() {
    pac = null;
    var hoje = partes(new Date().toISOString()).dia, base = instante(hoje, "00:00");
    var diaSemana = new Date(hoje + "T12:00:00Z").getUTCDay();
    var ini = new Date(base.getTime() - ((diaSemana + 6) % 7) * 864e5 + semana * 7 * 864e5), fim = new Date(ini.getTime() + 7 * 864e5);
    var pacientes = await api.pacientes(), todos = await api.horarios(ini.toISOString(), fim.toISOString()), prox = await api.proximo();
    var visiveis = todos.filter(function (s) { return filtroAgenda === "todos" || (filtroAgenda === "livres" ? s.status === "livre" : s.status !== "livre"); });
    var filtro = lista("ver", [["todos", "Todos os horários"], ["ocupados", "Ocupados"], ["livres", "Livres"]], filtroAgenda);
    filtro.setAttribute("aria-label", "Filtrar horários");
    filtro.addEventListener("change", function () { filtroAgenda = filtro.value; tentar(telaAgenda); });
    function mudar(n) { return function () { semana = n; dizer(""); tentar(telaAgenda); }; }
    var dias = {};
    visiveis.forEach(function (s) { var d = partes(s.starts_at).dia; (dias[d] = dias[d] || []).push(s); });
    function item(s) {
      var livre = s.status === "livre";
      var final = partes(new Date(new Date(s.starts_at).getTime() + s.duration_min * 60000).toISOString()).hora;
      var editar = form(function (d) { return tentar(async function () { await api.salvarHorario(s.id, lerHorario(d)); await telaAgenda(); }, "Horário atualizado."); },
        camposHorario(s, pacientes, "e" + s.id), h("p", {}), botao("Salvar"),
        livre ? claro("Apagar horário", function () { if (confirm("Apagar este horário livre?")) tentar(async function () { await api.apagarHorario(s.id); await telaAgenda(); }, "Horário apagado."); }) : null);
      return h("div", { class: "item" },
        h("p", {}, h("strong", {}, partes(s.starts_at).hora + "–" + final), " ", livre ? selo("Livre", "ok") : [nomeDe(pacientes, s.patient_id, nomesAgenda) + " ", selo(situacoes[s.status], s.status === "agendada" ? "pend" : "")], " ", selo(formato(s.mode))),
        h("details", {}, h("summary", {}, "Alterar"), editar));
    }
    var novo = form(function (d) {
        var um = lerHorario(d), n = +d.get("semanas");
        var varios = Array.from({ length: n }, function (_, i) { return Object.assign({}, um, { starts_at: new Date(new Date(um.starts_at).getTime() + i * 7 * 864e5).toISOString() }); });
        return tentar(async function () { await api.criarHorarios(varios); await telaAgenda(); }, n > 1 ? "Horários criados." : "Horário criado.");
      },
      h("h3", {}, "Novo horário"), camposHorario({}, pacientes, "n"),
      campo("Repetir semanalmente (total de semanas)", entrada("semanas", "number", { value: 1, min: 1, max: 12, required: true })), h("p", {}), botao("Criar"));
    mostrar(menuGeral("agenda"), cartaoProximo(prox, pacientes, nomesAgenda),
      caixa(h("h2", {}, "Semana de " + ini.toLocaleDateString("pt-BR", { timeZone: FUSO })),
        h("p", {}, claro("← Anterior", mudar(semana - 1)), claro("Esta semana", mudar(0)), claro("Próxima →", mudar(semana + 1)),
          claro(nomesAgenda ? "Ocultar nomes" : "Mostrar nomes", function () { nomesAgenda = !nomesAgenda; tentar(telaAgenda); })),
        filtro,
        Object.keys(dias).length ? Object.keys(dias).map(function (d) {
          return [h("h3", {}, new Date(d + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" })), dias[d].map(item)];
        }) : h("p", {}, "Nenhum horário nesta semana.")),
      novo);
  }

  // ---------- Termos globais ----------
  async function telaTermos() {
    var t = await api.termos();
    mostrar(menuGeral("termos"),
      caixa(h("h2", {}, "Versões publicadas"), t.map(function (v) { return h("p", {}, v.title + " · " + v.kind + " · " + v.version + (v.active ? " · vigente" : "")); })),
      form(function (d) {
          if (!confirm("Publicar torna esta versão vigente e exige novo aceite de todos. Continuar?")) return;
          return tentar(async function () { await api.publicarTermo(Object.fromEntries(d)); await telaTermos(); }, "Versão publicada.");
        },
        h("h3", {}, "Publicar nova versão"), h("p", { class: "alerta" }, "Publique somente textos já revisados pelo jurídico e pela supervisão."),
        campo("Documento", lista("kind", [["politica", "Política de privacidade"], ["tcle", "TCLE"], ["assentimento", "Assentimento"], ["uso_portal", "Uso do portal"]])),
        campo("Versão", entrada("version", "text", { required: true })), campo("Título", entrada("title", "text", { required: true })),
        campo("Texto completo", area("body", 60000)), h("p", {}), botao("Publicar")));
  }

  // ---------- Visão individual ----------
  var abas = { identificacao: "Identificação", acessos: "Acessos", plano: "Plano", sessoes: "Sessões", contrato: "Contrato", respostas: "Anamnese e check-ins",
    prontuario: "Prontuário", publicar: "Publicar", pedidos: "Pedidos LGPD" };
  async function desenhar() {
    var menu = h("nav", { class: "abas", "aria-label": "Seções do paciente" }, Object.keys(abas).map(function (k) {
      return h("button", { type: "button", "aria-current": k === aba ? "page" : false, onclick: function () { aba = k; dizer(""); tentar(desenhar); } }, abas[k]);
    }));
    var corpo = await telas[aba](pac.id);
    mostrar.apply(null, [claro("← Pacientes", function () { dizer(""); tentar(telaLista); }),
      h("h2", {}, pac.codigo + (nomes ? " · " + pac.nome : "")), h("p", { class: "meta" }, pac.faixa + " · " + pac.situacao), menu].concat(corpo));
  }
  function depois(fn, msg) { return tentar(async function () { await fn(); await desenhar(); }, msg); }
  function quem(v, id) { var x = v.filter(function (a) { return a.user_id === id; })[0]; return x ? x.relation + " (" + x.email + ")" : "usuário"; }

  var telas = {
    identificacao: async function (p) {
      var i = await api.identidade(p);
      var campos = [["full_name", "Nome completo"], ["birth_date", "Nascimento", "date"], ["phone", "Telefone"], ["email", "E-mail de contato"],
        ["cpf", "CPF (só se necessário para recibo)"], ["support_contact", "Contato de apoio"], ["local_health_service", "Serviço de saúde da cidade"]];
      return [form(function (d) {
          var o = {}; campos.forEach(function (c) { o[c[0]] = d.get(c[0]).trim() || null; }); o.updated_at = new Date().toISOString();
          return depois(async function () { await api.salvarIdentidade(p, o); if (o.full_name) pac.nome = o.full_name; }, "Salvo.");
        }, campos.map(function (c) { return campo(c[1], entrada(c[0], c[2], { value: i[c[0]] || "", required: c[0] === "full_name" })); }),
          h("p", {}), botao("Salvar")),
        form(function (d) { return depois(async function () { await api.situacao(p, d.get("s")); pac.situacao = d.get("s"); }, "Situação atualizada."); },
          campo("Situação do atendimento", lista("s", [["ativo", "Ativo"], ["pausado", "Pausado"], ["encerrado", "Encerrado"]], pac.situacao)),
          h("p", {}), botao("Atualizar"))];
    },
    acessos: async function (p) {
      var v = await api.vinculos(p), a = await api.aceites(p), soltas = await api.contasSemVinculo();
      var email = entrada("email", "email", { required: true });
      var escolha = lista("conta", [["", "Escolha uma conta (ou digite o e-mail abaixo)"]].concat(soltas.map(function (c) {
        return [c.email, c.email + (c.google ? " · Google" : " · senha") + " · " + data(c.created_at)]; })));
      escolha.addEventListener("change", function () { email.value = escolha.value; });
      return [caixa(h("h3", {}, "Quem acessa o portal"), v.length ? v.map(function (x) {
          return h("p", {}, x.email + " · " + x.relation + " ", x.revoked_at ? "· encerrado" : claro("Encerrar acesso", function () {
            if (confirm("Encerrar o acesso de " + x.email + "?")) depois(function () { return api.encerrarVinculo(x.id); }, "Acesso encerrado."); }));
        }) : h("p", {}, "Ninguém vinculado.")),
        form(function (d) { return depois(function () { return api.vincular(p, d.get("email"), d.get("relacao")); }, "Vínculo criado."); },
          h("h3", {}, "Vincular conta"), h("p", { class: "meta" }, "Envie antes o convite em Authentication > Users, no Supabase. Confira o vínculo legal do responsável."),
          campo("Contas sem vínculo", escolha), h("p", { class: "meta" }, "Confirme com a pessoa que o e-mail é dela antes de vincular."),
          campo("E-mail da conta", email),
          campo("Relação", lista("relacao", pac.faixa === "crianca" ? [["responsavel", "Responsável"]] : [["titular", "Titular"], ["responsavel", "Responsável"]])),
          h("p", {}), botao("Vincular")),
        caixa(h("h3", {}, "Aceites"), a.length ? a.map(function (x) {
          return h("p", {}, x.consent_versions.title + " · " + x.consent_versions.version + " · " + quem(v, x.user_id) + " · " + data(x.accepted_at) + (x.revoked_at ? " · revogado" : ""));
        }) : h("p", {}, "Nenhum aceite."))];
    },
    plano: async function (p) {
      var planos = await api.planos(p), notas = await api.notasPlano(p), ciencias = await api.cienciasPlano(p), v = await api.vinculos(p);
      var publico = pac.faixa === "crianca" ? [["responsavel", "Responsável"]]
        : [["titular", "Somente o titular"], ["responsavel", "Somente o responsável"], ["ambos", "Titular e responsável"]];
      function editor(x, pre) {
        var nota = (notas.filter(function (n) { return n.plan_id === x.id; })[0] || {}).content || "";
        function c(rotulo, nome, el) { el.id = pre + nome; return [h("label", { for: el.id }, rotulo), el]; }
        function texto(nome, max, valor, obrigatorio) { return h("textarea", { name: nome, maxlength: max, required: !!obrigatorio }, valor || ""); }
        var visivel = h("input", { type: "checkbox", name: "visivel", checked: !!x.published });
        var confirma = h("input", { type: "checkbox", name: "confirma", checked: !!x.guardian_disclosure_confirmed });
        var destino = lista("audience", publico, x.audience || publico[0][0]);
        var linha = h("label", { class: "opcao" }, confirma, "Revisei: o responsável recebe apenas o estritamente essencial.");
        function atualizar() { linha.hidden = pac.faixa === "crianca" || destino.value === "titular"; confirma.required = !linha.hidden; }
        destino.addEventListener("change", function () { confirma.checked = false; atualizar(); }); atualizar();
        return form(function (d) {
            var novo = { audience: d.get("audience"), goal: d.get("goal").trim(), frequency: d.get("frequency"), mode: d.get("mode"), status: d.get("status"),
              milestones: d.get("milestones").trim() || null, next_review: d.get("review") || null, guidance: d.get("guidance").trim() || null,
              guardian_disclosure_confirmed: d.get("confirma") === "on", published: d.get("visivel") === "on" };
            var obs = d.get("nota").trim();
            return depois(async function () {
              var salvo = await api.salvarPlano(p, x.id, novo);
              if (obs || nota) await api.salvarNotaPlano(p, salvo.id, obs);
            }, "Plano salvo.");
          },
          h("h3", {}, x.id ? "Editar plano · versão " + x.version : "Novo plano"),
          c("Objetivo terapêutico geral", "goal", texto("goal", 600, x.goal, true)),
          h("p", { class: "meta" }, "Linguagem simples, sem diagnóstico nem detalhes sensíveis."),
          c("Frequência", "frequency", lista("frequency", [["semanal", "Semanal"], ["quinzenal", "Quinzenal"], ["mensal", "Mensal"], ["a_combinar", "A combinar"]], x.frequency)),
          c("Modalidade", "mode", lista("mode", [["presencial", "Presencial"], ["online", "Online"], ["hibrido", "Online e presencial"]], x.mode)),
          c("Status", "status", lista("status", [["ativo", "Ativo"], ["pausado", "Pausado"], ["concluido", "Concluído"]], x.status)),
          c("Marcos e revisões", "milestones", texto("milestones", 2000, x.milestones)),
          c("Próxima revisão", "review", entrada("review", "date", { value: x.next_review || "" })),
          c("Orientações para quem lê", "guidance", texto("guidance", 2000, x.guidance)),
          c("Destinatário no portal", "audience", destino), linha,
          h("label", { class: "opcao" }, visivel, "Visível no portal"),
          c("Observações privativas (nunca aparecem no portal)", "nota", texto("nota", 4000, nota)),
          h("p", {}), botao("Salvar plano"),
          x.id && !x.published ? claro("Apagar rascunho", function () {
            if (confirm("Apagar este plano não publicado?")) depois(function () { return api.apagarPlano(x.id); }, "Rascunho apagado."); }) : null,
          ciencias.filter(function (k) { return k.plan_id === x.id; }).map(function (k) {
            return h("p", { class: "meta" }, "Ciência da versão " + k.version + ": " + quem(v, k.user_id) + " em " + new Date(k.acked_at).toLocaleString("pt-BR", { timeZone: FUSO }));
          }));
      }
      return planos.map(function (x) { return editor(x, "p" + x.id); }).concat([editor({}, "novo")]);
    },
    sessoes: async function (p) {
      var l = await api.sessoes(p);
      return [caixa(h("h3", {}, "Sessões"), l.length ? l.map(function (s) {
          return h("div", { class: "item" }, h("p", {}, h("strong", {}, quando(s.starts_at)), " ", selo(formato(s.mode)), " ", selo(situacoes[s.status], s.status === "agendada" ? "pend" : "")));
        }) : h("p", {}, "Nenhuma sessão."), h("p", { class: "meta" }, "Para marcar ou alterar, use a Agenda."))];
    },
    contrato: async function (p) {
      var l = await api.contratos(p), v = await api.vinculos(p);
      var sit = (await api.situacaoDocumentos()).filter(function (x) { return x.patient_id === p; })[0] || { status: "sem_contrato", missing: [] };
      var atual = l.filter(function (c) { return !c.superseded_at; })[0] || {};
      var itens = { politica: "Política de privacidade", tcle: "TCLE", assentimento: "Assentimento", uso_portal: "Uso do portal", contrato: "Contrato" };
      return [caixa(h("h3", {}, "Situação dos documentos"), h("p", {}, seloDoc(sit.status)),
          sit.missing.length ? h("ul", {}, sit.missing.map(function (m) { var x = m.split(":"); return h("li", {}, itens[x[1]] + " · falta o " + (x[0] === "titular" ? "titular" : "responsável")); })) : null),
        caixa(h("h3", {}, "Contratos publicados"), l.length ? l.map(function (c) {
          return h("div", { class: "item" }, h("p", {}, h("strong", {}, "Versão " + c.version), c.superseded_at ? " (substituída)" : " (vigente)"),
            c.contract_signatures.length ? c.contract_signatures.map(function (s) { return h("p", {}, selo("Assinado", "ok"), " " + quem(v, s.user_id) + " · " + new Date(s.signed_at).toLocaleString("pt-BR", { timeZone: FUSO })); })
              : h("p", {}, selo("Pendente", "pend")));
        }) : h("p", {}, "Nenhum contrato.")),
        form(function (d) {
            if (!confirm("Publicar cria uma nova versão, que precisa ser assinada. Continuar?")) return;
            return depois(function () { return api.publicarContrato(p, { frequency: d.get("frequency"), duration: +d.get("duration"), fee: d.get("fee"), cancellation: d.get("cancellation"), body: d.get("body") }); }, "Contrato publicado.");
          },
          h("h3", {}, l.length ? "Publicar nova versão" : "Publicar contrato"), h("p", { class: "alerta" }, "Use somente texto já revisado pelo jurídico e pela supervisão."),
          campo("Frequência", entrada("frequency", "text", { required: true, maxlength: 200, value: atual.frequency || "" })),
          campo("Duração (minutos)", entrada("duration", "number", { required: true, min: 10, max: 240, value: atual.duration_min || 50 })),
          campo("Valor e forma de pagamento", entrada("fee", "text", { required: true, maxlength: 300, value: atual.fee || "" })),
          campo("Cancelamento e remarcação", h("textarea", { name: "cancellation", required: true, maxlength: 2000 }, atual.cancellation || "")),
          campo("Demais combinados (texto do contrato)", h("textarea", { name: "body", required: true, maxlength: 20000 }, atual.body || "")),
          h("p", {}), botao("Publicar contrato"))];
    },
    respostas: async function (p) {
      var v = await api.vinculos(p), an = await api.anamneses(p), ck = await api.checkins(p);
      return [caixa(h("h3", {}, "Anamneses enviadas"), an.length ? an.map(function (x) {
          return [h("p", { class: "meta" }, quem(v, x.created_by) + " · " + data(x.submitted_at)),
            Object.keys(x.answers).map(function (k) { return h("p", { class: "pre" }, k + ": " + (x.answers[k] || "—")); })];
        }) : h("p", {}, "Nenhuma enviada.")),
        caixa(h("h3", {}, "Check-ins"), ck.length ? ck.map(function (c) {
          return h("p", { class: "pre" }, data(c.created_at) + " · " + quem(v, c.created_by) + " · humor " + c.mood + "/5, ansiedade " + c.anxiety + "/10, sono " + c.sleep + "/5" + (c.note ? "\n" + c.note : ""));
        }) : h("p", {}, "Sem registros."))];
    },
    prontuario: async function (p) {
      var pr = await api.prontuario(p), no = await api.notas(p);
      return [form(function (d) {
          if (!confirm("O registro não poderá ser editado nem apagado. Salvar?")) return;
          return depois(function () { return api.registrar(p, { session_date: d.get("dia"), content: d.get("texto").trim(), addendum_of: d.get("adendo") || null }); }, "Registrado no prontuário.");
        },
        h("h3", {}, "Novo registro no prontuário"), h("p", { class: "meta" }, "O paciente tem direito de acesso a este conteúdo mediante pedido."),
        campo("Data da sessão", entrada("dia", "date", { required: true })),
        campo("Adendo a", lista("adendo", [["", "Registro novo"]].concat(pr.map(function (x) { return [x.id, data(x.session_date) + " · " + x.content.slice(0, 40)]; })))),
        campo("Demanda, procedimentos, evolução e encaminhamentos", area("texto", 20000)), h("p", {}), botao("Registrar")),
        caixa(h("h3", {}, "Histórico"), pr.length ? pr.map(function (x) { return h("p", { class: "pre" }, data(x.session_date) + (x.addendum_of ? " (adendo)" : "") + "\n" + x.content); }) : h("p", {}, "Sem registros.")),
        form(function (d) { return depois(function () { return api.anotar(p, d.get("nota").trim()); }, "Anotação salva."); },
          h("h3", {}, "Anotações privativas"), h("p", { class: "meta" }, "Registro documental restrito. Nunca aparece no portal."),
          campo("Anotação", area("nota", 20000)), h("p", {}), botao("Salvar anotação"),
          no.map(function (x) { return h("p", { class: "pre" }, data(x.created_at) + "\n" + x.content); }))];
    },
    publicar: async function (p) {
      var v = await api.vinculos(p), res = await api.resumos(p), doc = await api.emitidos(p);
      var publico = pac.faixa === "crianca" ? [["responsavel", "Responsável"]]
        : [["titular", "Somente o titular"], ["responsavel", "Somente o responsável"], ["ambos", "Titular e responsável"]];
      var quemVe = h("p", { class: "alerta", role: "status" });
      var destino = lista("audience", publico);
      var confirma = h("input", { type: "checkbox", name: "confirma" });
      var linha = h("label", { class: "opcao" }, confirma, "Revisei: o responsável recebe apenas o estritamente essencial.");
      function atualizar() {
        var d = destino.value, emails = v.filter(function (x) { return !x.revoked_at && (d === "ambos" || x.relation === d); }).map(function (x) { return x.email; });
        quemVe.textContent = "Quem verá: " + (emails.join(", ") || "ninguém com acesso no momento");
        linha.hidden = pac.faixa === "crianca" || d === "titular"; confirma.required = !linha.hidden; confirma.checked = false;
      }
      destino.addEventListener("change", atualizar); atualizar();
      var publicar = form(function (d) {
          if (!confirm("Publicar no portal?")) return;
          var base = { audience: d.get("audience"), title: d.get("titulo").trim(), body: d.get("texto").trim(),
            guardian_disclosure_confirmed: pac.faixa !== "crianca" && d.get("confirma") === "on" };
          var resumo = d.get("tipo") === "resumo";
          if (resumo) base.session_date = d.get("dia") || new Date().toISOString().slice(0, 10); else base.kind = d.get("tipo");
          return depois(function () { return api.publicar(resumo ? "shared_evolution" : "shared_documents", p, base); }, "Publicado no portal.");
        },
        h("h3", {}, "Publicar no portal"), h("p", { class: "meta" }, "Escreva um texto próprio para quem vai ler. Nunca cole o prontuário."),
        campo("Tipo", lista("tipo", [["resumo", "Resumo de evolução"], ["orientacao", "Orientação"], ["declaracao", "Declaração"], ["atestado", "Atestado"], ["relatorio", "Relatório"], ["laudo", "Laudo"], ["parecer", "Parecer"]])),
        campo("Destinatário", destino), quemVe, linha,
        campo("Data da sessão (resumos)", entrada("dia", "date")), campo("Título", entrada("titulo", "text", { required: true, maxlength: 120 })),
        campo("Texto", area("texto", 4000)), h("p", { class: "meta" }, "Texto no portal não tem assinatura digital. Documento com valor formal precisa ser assinado e entregue com protocolo."),
        h("p", {}), botao("Publicar"));
      function itens(tabela, l) {
        return l.map(function (x) {
          return h("p", {}, data(x.published_at) + " · " + x.title + " · " + x.audience + " ", x.revoked_at ? "· retirado" : claro("Retirar", function () {
            if (confirm("Retirar do portal? Quem já leu não deixa de saber.")) depois(function () { return api.retirar(tabela, x.id); }, "Retirado do portal."); }));
        });
      }
      return [publicar, caixa(h("h3", {}, "Publicados"), res.length + doc.length ? [itens("shared_evolution", res), itens("shared_documents", doc)] : h("p", {}, "Nada publicado."))];
    },
    pedidos: async function (p) {
      var l = await api.pedidos(p);
      if (!l.length) return [caixa("Nenhum pedido.")];
      return l.map(function (x) {
        return form(function (d) { return depois(function () { return api.responder(x.id, d.get("s"), d.get("resposta").trim()); }, "Resposta salva."); },
          h("h3", {}, x.kind + " · " + data(x.created_at)), h("p", { class: "pre" }, x.message || ""),
          campo("Situação", lista("s", [["aberta", "Aberta"], ["em_analise", "Em análise"], ["concluida", "Concluída"]], x.status)),
          campo("Resposta (visível a quem pediu)", h("textarea", { name: "resposta", maxlength: 2000 }, x.response || "")), h("p", {}), botao("Salvar"));
      });
    }
  };

  (async function () {
    if (!api) return telaConfig();
    await tentar(async function () {
      if (!(await api.sessao())) return telaLogin();
      if (api.precisaSenha) return telaSenha();
      await abrir();
    });
  })();
})();
