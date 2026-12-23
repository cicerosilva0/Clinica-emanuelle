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
    catch (e) { console.error(e.code || e.name); dizer(e.code === "P0001" ? e.message : e.code === "23P01" ? "Esse horário se sobrepõe a outro já cadastrado." : "Não foi possível concluir. Confira os dados e a conexão e tente de novo."); }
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

  function cabecalho(trilha, titulo, acao) {
    return h("div", { class: "cabecalho" }, h("div", {}, h("p", { class: "trilha" }, trilha), h("h2", {}, titulo)), acao || null);
  }
  function esqueleto() {
    return h("div", { "aria-busy": "true", "aria-label": "Carregando" }, h("div", { class: "esqueleto curto" }), h("div", { class: "esqueleto alto" }), h("div", { class: "esqueleto" }));
  }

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
    return h("nav", { class: "abas", "aria-label": "Áreas do painel" }, [["pacientes", "Pacientes", telaLista], ["agenda", "Agenda", telaAgenda], ["planos", "Planos e perfil", telaPlanos], ["termos", "Documentos e termos", telaTermos]].map(function (i) {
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

  // ---------- Planos e perfil profissional ----------
  var opModalidade = [["in_person", "Presencial"], ["online", "Online"], ["package", "Pacote"], ["recurring", "Recorrente"]];
  var opCiclo = [["per_session", "Por sessão"], ["monthly", "Por mês"], ["evaluation", "Avaliação"]];
  function formPlano(s) {
    var x = s || { modality: "in_person", billing_cycle: "per_session", duration_minutes: 50, is_active: true, sort_order: 100 };
    var pre = s ? s.id.slice(0, 8) : "novo";
    function c(rotulo, nome, el) { el.id = pre + "-" + nome; return [h("label", { for: el.id }, rotulo), el]; }
    return form(function (d) { return tentar(async function () {
        var valor = CT.centavos(d.get("valor"));
        if (!valor) return dizer("Informe o valor em reais, por exemplo 150,00.");
        var o = { name: d.get("nome").trim(), modality: d.get("modalidade"), price_cents: valor, billing_cycle: d.get("ciclo"),
          sessions_per_cycle: +d.get("sessoes") || null, duration_minutes: +d.get("duracao"), sort_order: +d.get("ordem"), is_active: d.get("ativo") === "on" };
        if (!s) o.slug = o.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 50) + "-" + Date.now().toString(36).slice(-4);
        await api.salvarServico(s && s.id, o); await telaPlanos(); dizer("Plano salvo.");
      }); },
      c("Nome", "nome", entrada("nome", "text", { required: true, maxlength: 120, value: x.name || "" })),
      h("div", { class: "grupo" },
        h("div", {}, c("Valor (R$)", "valor", entrada("valor", "text", { required: true, inputmode: "decimal", value: x.price_cents ? CT.reais(x.price_cents) : "" }))),
        h("div", {}, c("Modalidade", "modalidade", lista("modalidade", opModalidade, x.modality))),
        h("div", {}, c("Cobrança", "ciclo", lista("ciclo", opCiclo, x.billing_cycle))),
        h("div", {}, c("Sessões no ciclo", "sessoes", entrada("sessoes", "number", { min: 1, max: 31, value: x.sessions_per_cycle || "" }))),
        h("div", {}, c("Minutos", "duracao", entrada("duracao", "number", { required: true, min: 10, max: 240, value: x.duration_minutes }))),
        h("div", {}, c("Ordem", "ordem", entrada("ordem", "number", { value: x.sort_order })))),
      h("label", { class: "opcao" }, h("input", { type: "checkbox", name: "ativo", checked: x.is_active }), "Plano ativo (aparece no portal e no contrato)"),
      h("p", {}), botao(s ? "Salvar alterações" : "Criar plano"));
  }
  async function telaPlanos() {
    pac = null;
    var planos = await api.servicos(), q = await api.perfil();
    var novo = h("details", { class: "caixa" }, h("summary", {}, "Novo plano"), formPlano(null));
    var falta = !q.crp || q.crp === "00/00000" || !q.address;
    mostrar(menuGeral("planos"),
      cabecalho("Painel / Planos e perfil", "Planos e valores", claro("Novo plano", function () { novo.open = true; novo.scrollIntoView(); })),
      planos.length ? CT.planos(planos, function (s) { return h("details", {}, h("summary", {}, "Editar"), formPlano(s)); })
        : h("div", { class: "vazio" }, "Nenhum plano. Use o botão Novo plano."),
      h("p", { class: "meta" }, "Valores visíveis só para quem está logado. O site público não mostra preços."),
      novo,
      form(function (d) { return tentar(async function () {
          await api.salvarPerfil({ full_name: d.get("full_name").trim(), crp: d.get("crp").trim() || null, city: d.get("city").trim() || null, address: d.get("address").trim() || null });
          await telaPlanos(); dizer("Dados profissionais salvos.");
        }); },
        h("h3", {}, "Dados profissionais (vão para o contrato)"),
        falta ? h("p", { class: "alerta" }, "Preencha o CRP e o endereço: sem eles o contrato não pode ser emitido.") : null,
        campo("Nome completo", entrada("full_name", "text", { required: true, value: q.full_name, maxlength: 200 })),
        campo("CRP", entrada("crp", "text", { value: q.crp || "", placeholder: "11/00000", maxlength: 20 })),
        campo("Cidade", entrada("city", "text", { value: q.city || "", maxlength: 120 })),
        campo("Endereço de atendimento", entrada("address", "text", { value: q.address || "", maxlength: 300 })),
        h("p", {}), botao("Salvar dados")));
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
    function irPara(k) { return function () { aba = k; dizer(""); tentar(desenhar); }; }
    var topo = [h("div", { class: "cabecalho" }, h("div", {},
        h("p", { class: "trilha" }, h("button", { type: "button", onclick: function () { dizer(""); tentar(telaLista); } }, "← Pacientes"), " / " + pac.codigo + " / " + abas[aba]),
        h("h2", {}, pac.codigo + (nomes ? " · " + pac.nome : "")), h("p", { class: "meta" }, pac.faixa + " · " + pac.situacao)),
      aba !== "contrato" ? h("button", { type: "button", class: "btn", onclick: irPara("contrato") }, "Gerar contrato") : null), menu];
    mostrar.apply(null, topo.concat(esqueleto()));
    var corpo = await telas[aba](pac.id);
    mostrar.apply(null, topo.concat(corpo));
  }
  function depois(fn, msg) { return tentar(async function () { await fn(); await desenhar(); }, msg); }
  function quem(v, id) { var x = v.filter(function (a) { return a.user_id === id; })[0]; return x ? x.relation + " (" + x.email + ")" : "usuário"; }

  var telas = {
    identificacao: async function (p) {
      var i = await api.identidade(p), planos = await api.servicos();
      var campos = [["full_name", "Nome completo"], ["birth_date", "Nascimento", "date"], ["phone", "Telefone"], ["email", "E-mail de contato"],
        ["cpf", "CPF do paciente (exigido no contrato de adulto)"], ["rg", "RG (opcional)"], ["address", "Endereço completo"],
        ["guardian_name", "Responsável legal (criança ou adolescente)"], ["guardian_cpf", "CPF do responsável legal"], ["support_contact", "Contato de apoio"], ["local_health_service", "Serviço de saúde da cidade"]];
      var entradas = campos.map(function (c) {
        var el = entrada(c[0], c[2], { value: i[c[0]] || "", required: c[0] === "full_name" });
        if (/cpf$/.test(c[0])) { CT.mascarar(el); el.value = CT.cpfMascara(el.value); }
        return campo(c[1], el);
      });
      var plano = lista("plan_id", [["", "Sem plano definido"]].concat(planos.filter(function (s) { return s.is_active || s.id === i.plan_id; })
        .map(function (s) { return [s.id, s.name + " · " + CT.brl(s.price_cents)]; })), i.plan_id || "");
      return [form(function (d) {
          var o = {}; campos.forEach(function (c) { o[c[0]] = d.get(c[0]).trim() || null; }); o.plan_id = d.get("plan_id") || null; o.updated_at = new Date().toISOString();
          var ruim = ["cpf", "guardian_cpf"].filter(function (k) { return o[k] && !CT.cpfValido(o[k]); });
          if (ruim.length) return dizer("CPF inválido no campo do " + (ruim[0] === "cpf" ? "paciente" : "responsável") + ".");
          return depois(async function () { await api.salvarIdentidade(p, o); if (o.full_name) pac.nome = o.full_name; }, "Salvo.");
        }, entradas, campo("Plano", plano), h("p", {}), botao("Salvar")),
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
      var l = await api.contratos(p), v = await api.vinculos(p), planos = await api.servicos(), i = await api.identidade(p);
      var sit = (await api.situacaoDocumentos()).filter(function (x) { return x.patient_id === p; })[0] || { status: "sem_contrato", missing: [] };
      var itens = { politica: "Política de privacidade", tcle: "TCLE", assentimento: "Assentimento", uso_portal: "Uso do portal", contrato: "Contrato" };
      var rascunho = l.filter(function (c) { return c.status === "draft"; })[0];
      var vigente = l.filter(function (c) { return !c.superseded_at && c.status !== "draft"; })[0];
      var base = rascunho || vigente || {};
      var ativos = planos.filter(function (s) { return s.is_active; });
      async function visao(c, extra) {
        var f = await CT.folha(c);
        return [f, h("div", { class: "acoes" }, claro(c.status === "draft" ? "Imprimir prévia" : "Imprimir ou salvar em PDF", function () { CT.imprimir(f); }), extra || null)];
      }
      var editor;
      if (!ativos.length) editor = h("div", { class: "vazio" }, h("p", {}, "Não há plano ativo para gerar o contrato."),
        claro("Ir para Planos e perfil", function () { tentar(telaPlanos); }));
      else {
        var atualId = ativos.some(function (s) { return s.id === base.plan_id; }) ? base.plan_id
          : ativos.some(function (s) { return s.id === i.plan_id; }) ? i.plan_id : ativos[0].id;
        function doPlano(id) { return ativos.filter(function (s) { return s.id === id; })[0]; }
        var selPlano = lista("plano", ativos.map(function (s) { return [s.id, s.name + " · " + CT.brl(s.price_cents)]; }), atualId);
        var valor = entrada("valor", "text", { required: true, inputmode: "decimal", value: CT.reais(base.plan_id === atualId ? base.price_cents : doPlano(atualId).price_cents) });
        var formato = lista("formato", [["presencial", "Presencial"], ["online", "Online"], ["hibrido", "Híbrido"]],
          base.format || (doPlano(atualId).modality === "online" ? "online" : "presencial"));
        selPlano.addEventListener("change", function () {
          var s = doPlano(selPlano.value); valor.value = CT.reais(s.price_cents);
          if (s.modality === "online") formato.value = "online"; else if (s.modality === "in_person") formato.value = "presencial";
        });
        editor = form(function (d) {
            var cents = CT.centavos(d.get("valor"));
            if (!cents) return dizer("Informe o valor em reais, por exemplo 150,00.");
            if (cents !== doPlano(d.get("plano")).price_cents && d.get("observacao").trim().length < 5) return dizer("O valor difere do plano: escreva a observação.");
            return tentar(async function () {
              var r = await api.salvarRascunho(p, { plano: d.get("plano"), valor: cents, observacao: d.get("observacao"), formato: d.get("formato"),
                inicio: d.get("inicio"), horas: +d.get("horas"), extra: d.get("extra") });
              await desenhar();
              dizer(r.faltas.length ? "Rascunho salvo. Para emitir ainda falta: " + r.faltas.join(", ") + "." : "Rascunho salvo. Confira a prévia abaixo e emita.");
            });
          },
          h("h3", {}, rascunho ? "Editar rascunho" : "Novo contrato"),
          h("p", { class: "meta" }, "Os dados das partes vêm da ficha (aba Identificação) e de Planos e perfil."),
          campo("Plano", selPlano),
          h("div", { class: "grupo" },
            h("div", {}, campo("Valor combinado (R$)", valor)),
            h("div", {}, campo("Formato", formato)),
            h("div", {}, campo("Início", entrada("inicio", "date", { required: true, value: base.start_date || new Date().toISOString().slice(0, 10) }))),
            h("div", {}, campo("Antecedência para cancelar (h)", entrada("horas", "number", { required: true, min: 0, max: 168, value: base.cancellation_hours != null ? base.cancellation_hours : 24 })))),
          campo("Observação (obrigatória se o valor divergir; aparece no contrato)", h("textarea", { name: "observacao", maxlength: 500 }, base.price_note || "")),
          campo("Condições adicionais (opcional)", h("textarea", { name: "extra", maxlength: 8000 }, base.extra_terms || "")),
          h("p", { class: "alerta" }, "As cláusulas padrão precisam de revisão jurídica e de supervisão antes do uso real."),
          h("p", {}), botao("Salvar rascunho e ver prévia"));
      }
      var previa = rascunho ? h("div", { class: "caixa" }, h("h3", {}, "Prévia da versão " + rascunho.version + " ", CT.selo("draft")),
        await visao(rascunho, h("button", { type: "button", class: "btn", onclick: function () {
          if (!confirm("Emitir para assinatura? O texto não poderá mais ser alterado e substitui o contrato vigente.")) return;
          depois(function () { return api.emitir(rascunho.id); }, "Contrato emitido. Ele já aparece no portal.");
        } }, "Emitir para assinatura"))) : null;
      function invalidar(c) {
        return h("details", {}, h("summary", {}, "Invalidar este contrato"), form(function (d) {
            if (!confirm("Invalidar o contrato? O registro é mantido no histórico.")) return;
            return depois(function () { return api.invalidar(c.id, d.get("motivo")); }, "Contrato invalidado.");
          }, campo("Justificativa", entrada("motivo", "text", { required: true, minlength: 5, maxlength: 500 })), h("p", {}), botao("Invalidar")));
      }
      var atual = vigente ? h("div", { class: "caixa" }, h("h3", {}, "Vigente: versão " + vigente.version + " ", CT.selo(vigente.status)),
        vigente.contract_signatures.map(function (s) { return h("p", {}, quem(v, s.user_id) + " · " + CT.dataHora(s.signed_at)); }),
        await visao(vigente), invalidar(vigente)) : null;
      var outros = [];
      for (var c of l.filter(function (c) { return c !== vigente && c !== rascunho; })) {
        var vis = await visao(c);
        outros.push(h("details", {}, h("summary", {}, "Versão " + c.version + " · " + { signed: "assinada (substituída)", voided: "invalidada", pending_signature: "substituída" }[c.status]), vis));
      }
      return [caixa(h("h3", {}, "Situação dos documentos"), h("p", {}, seloDoc(sit.status)),
          sit.missing.length ? h("ul", {}, sit.missing.map(function (m) { var x = m.split(":"); return h("li", {}, itens[x[1]] + " · falta o " + (x[0] === "titular" ? "titular" : "responsável")); })) : null),
        previa, atual, editor, outros.length ? caixa(h("h3", {}, "Histórico"), outros) : null];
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
