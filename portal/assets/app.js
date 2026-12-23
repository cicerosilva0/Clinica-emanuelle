(function () {
  var tela = document.getElementById("tela"), aviso = document.getElementById("aviso"),
      btSair = document.getElementById("sair");
  var cfg = window.PORTAL, configurado = !/SEU-PROJETO/.test(cfg.url) && !/SUBSTITUA/.test(cfg.key);
  // Erro devolvido pelo login com Google (lido antes de o Supabase tocar no endereço)
  var retorno = new URLSearchParams(location.hash.slice(1) || location.search);
  var api = configurado ? window.dadosSupabase(cfg) : null;
  var ctx, pac, aba = "documentos", relogio;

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
    catch (e) { console.error(e.code || e.name); dizer(e.code === "P0001" ? e.message : "Não foi possível concluir. Confira os dados e a conexão e tente de novo."); }
  }
  function data(s) { return new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("pt-BR"); }
  var FUSO = "America/Fortaleza";
  function quando(s) { return new Date(s).toLocaleString("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
  function selo(t, tipo) { return h("span", { class: "selo " + (tipo || "") }, t); }
  var situacoes = { agendada: "Agendada", realizada: "Realizada", faltou: "Falta registrada", cancelada: "Cancelada", livre: "Livre" };
  function formato(m) { return m === "online" ? "Online" : "Presencial"; }
  function dataHora(s) { return new Date(s).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" }); }
  // Contrato: assina o próprio adulto; para criança e adolescente, o responsável
  function assinante() { return pac.relacao === (pac.faixa === "adulto" ? "titular" : "responsavel"); }
  function claro(t, fn) { return h("button", { type: "button", class: "btn claro", onclick: fn }, t); }
  function linkSeguro(u) { return /^https:\/\//.test(u || ""); }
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

  // ---------- Entrada ----------
  function telaConfig() {
    mostrar(h("div", { class: "caixa" }, h("h2", {}, "Portal ainda não configurado"),
      h("p", {}, "Preencha assets/config.js com a URL e a chave publishable do Supabase."),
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
    mostrar(form(function (d) {
        return tentar(async function () { await api.entrar(d.get("email"), d.get("senha")); await abrir(); });
      },
      h("h2", {}, "Entrar"),
      api.demo ? h("p", { class: "msg" }, "Demonstração: digite qualquer e-mail e senha fictícios.") : null,
      campo("E-mail", h("input", { type: "email", name: "email", required: true, autocomplete: "username" })),
      campo("Senha", h("input", { type: "password", name: "senha", required: true, autocomplete: "current-password" })),
      h("p", { class: "meta" }, "O acesso é criado por convite da psicóloga."),
      botao("Entrar"),
      api.entrarGoogle ? h("button", { class: "btn claro", type: "button", onclick: function () {
        tentar(api.entrarGoogle);
      } }, "Entrar com Google") : null,
      api.demo ? null : h("button", { class: "btn claro", type: "button", onclick: function () {
        var email = document.getElementById("email").value;
        if (!email) return dizer("Digite seu e-mail e clique novamente.");
        tentar(function () { return api.recuperar(email); }, "Se o e-mail estiver cadastrado, você receberá um link.");
      } }, "Esqueci a senha"),
      h("p", {}, h("a", { href: "/" }, "← Voltar ao início"))));
  }
  function telaSenha() {
    mostrar(form(function (d) {
        return tentar(async function () {
          await api.novaSenha(d.get("nova"));
          api.precisaSenha = false; history.replaceState(null, "", location.pathname); await abrir();
        }, "Senha definida.");
      },
      h("h2", {}, "Defina sua senha"),
      campo("Nova senha (mínimo de 12 caracteres)", h("input", { type: "password", name: "nova", minlength: 12, required: true, autocomplete: "new-password" })),
      botao("Salvar senha")));
  }
  async function sair(motivo) {
    clearTimeout(relogio);
    await api.sair(); ctx = pac = null; aba = "documentos"; if (!api.demo) return irParaAcesso(motivo); telaLogin(); dizer(motivo);
  }
  btSair.addEventListener("click", function () { sair(""); });
  // Encerra após 15 minutos sem uso (computadores compartilhados)
  function renovar() {
    if (!ctx) return;
    clearTimeout(relogio);
    relogio = setTimeout(function () { sair("Sessão encerrada por inatividade."); }, 15 * 60000);
  }
  ["click", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, renovar); });

  async function abrir() {
    // Quem decide o destino é o banco.
    var rota = await api.rota();
    if (rota === "psicologa") return location.replace("/painel/");
    if (rota !== "portal") return irParaAcesso();
    ctx = await api.contexto(); btSair.hidden = false; renovar();
    if (!ctx.pacientes.length) return irParaAcesso();
    pac = ctx.pacientes[0];
    var falta = (await api.pendentes(pac.id)).length;
    if (!falta && assinante()) falta = (await api.contratos(pac.id)).some(function (c) { return !c.superseded_at && !c.contract_signatures.length; });
    aba = falta ? "documentos" : "sessoes";
    await desenhar();
  }

  // ---------- Área logada ----------
  async function desenhar() {
    var nomes = { sessoes: "Sessões", plano: "Plano", contrato: "Contrato", documentos: "Documentos", anamnese: "Anamnese", diario: "Como estou", evolucao: "Minha evolução", privacidade: "Privacidade" };
    var seletor = ctx.pacientes.length > 1 ? h("select", { "aria-label": "Pessoa atendida", onchange: function (e) {
      pac = ctx.pacientes[e.target.selectedIndex]; tentar(desenhar);
    } }, ctx.pacientes.map(function (p) { return h("option", { selected: p === pac }, p.nome); })) : h("p", { class: "meta" }, "Atendimento de: " + pac.nome);
    var menu = h("nav", { class: "abas", "aria-label": "Seções" }, Object.keys(nomes).map(function (k) {
      return h("button", { type: "button", "aria-current": k === aba ? "page" : false, onclick: function () { aba = k; dizer(""); tentar(desenhar); } }, nomes[k]);
    }));
    var cabecalho = h("div", { class: "cabecalho" }, h("div", {}, h("p", { class: "trilha" }, "Portal / " + nomes[aba]), h("h2", {}, nomes[aba])));
    mostrar(seletor, menu, cabecalho, esqueleto());
    var pendente = null;
    if (assinante()) pendente = (await api.contratos(pac.id)).filter(function (c) { return !c.superseded_at && c.status === "pending_signature"; })[0];
    if (pendente && aba !== "contrato") cabecalho.append(h("button", { type: "button", class: "btn", onclick: function () { aba = "contrato"; dizer(""); tentar(desenhar); } }, "Ler e assinar o contrato"));
    var corpo = await telas[aba]();
    mostrar.apply(null, [seletor, menu, cabecalho,
      pendente && aba !== "contrato" ? h("p", { class: "alerta" }, "Há um contrato aguardando a sua assinatura.") : null].concat(corpo));
  }
  function esqueleto() {
    return h("div", { "aria-busy": "true", "aria-label": "Carregando" }, h("div", { class: "esqueleto curto" }), h("div", { class: "esqueleto alto" }), h("div", { class: "esqueleto" }));
  }
  async function bloqueio() {
    return (await api.podeEscrever(pac.id)) ? null : h("div", { class: "caixa" },
      "Para preencher, é preciso aceitar os documentos vigentes. No caso de adolescentes, o responsável também precisa aceitar o termo dele.");
  }

  var perguntas = {
    titular: [["motivo", "O que fez você procurar atendimento agora?"], ["desde", "Desde quando percebe isso?"],
      ["historico", "Já fez acompanhamento psicológico ou psiquiátrico? Como foi?"], ["saude", "Há condições de saúde ou medicamentos que considera importante informar?"],
      ["rotina", "Como estão sono, alimentação, estudo ou trabalho?"], ["apoio", "Com quem você pode contar?"], ["expectativa", "O que espera do processo?"]],
    responsavel: [["motivo", "O que motivou a busca por atendimento?"], ["desenvolvimento", "Há algo importante sobre o desenvolvimento?"],
      ["escola", "Como está a vida escolar ou ocupacional?"], ["saude", "Há condições de saúde ou medicamentos relevantes?"],
      ["convivencia", "Como é a convivência em casa e com outras pessoas?"], ["historico", "Houve acompanhamentos anteriores?"], ["expectativa", "O que vocês esperam do processo?"]]
  };

  function formAssinatura(c) {
    var cpf = CT.mascarar(h("input", { name: "cpf", type: "text", required: true, autocomplete: "off", placeholder: "000.000.000-00", maxlength: 14 }));
    return form(function (d) {
        var nome = d.get("nome").trim(), doc = d.get("cpf");
        if (!CT.cpfValido(doc)) return dizer("CPF inválido. Confira os números.");
        var caixaDialogo = h("dialog", { "aria-labelledby": "aceite-titulo" });
        function fechar() { caixaDialogo.close(); caixaDialogo.remove(); }
        caixaDialogo.append(h("h3", { id: "aceite-titulo" }, "Confirmar assinatura"),
          h("p", {}, "Você, " + nome + ", aceita a versão " + c.version + " deste contrato. O aceite fica registrado com data, hora e o código de integridade do texto, e não pode ser editado depois."),
          h("div", { class: "acoes" }, h("button", { type: "button", class: "btn", onclick: async function () {
              fechar();
              await tentar(async function () { await api.assinar(c.id, await CT.sha256(c.rendered_text), nome, doc); await desenhar(); }, "Contrato assinado.");
            } }, "Confirmar aceite"), claro("Voltar", fechar)));
        caixaDialogo.addEventListener("cancel", function () { caixaDialogo.remove(); });
        document.body.append(caixaDialogo);
        caixaDialogo.showModal();
      },
      h("h3", {}, "Assinar"),
      campo("Seu nome completo", h("input", { name: "nome", type: "text", required: true, minlength: 5, maxlength: 200, autocomplete: "name" })),
      campo("Seu CPF", cpf), h("p", { class: "meta" }, "Guardamos apenas os 4 últimos dígitos junto da assinatura."),
      h("label", {}, h("input", { type: "checkbox", required: true }), "Li o contrato inteiro, entendi e aceito."),
      h("p", { class: "meta" }, "Aceite eletrônico, sem certificado digital ICP-Brasil."), botao("Assinar contrato"));
  }

  var telas = {
    sessoes: async function () {
      var todas = await api.sessoes(pac.id), livres = await api.livres(), agora = Date.now();
      function fim(s) { return new Date(s.starts_at).getTime() + s.duration_min * 60000; }
      var proximas = todas.filter(function (s) { return s.status === "agendada" && fim(s) >= agora; }).reverse();
      var antes = todas.filter(function (s) { return proximas.indexOf(s) < 0; }).slice(0, 12);
      function item(s, futura) {
        return h("div", { class: "item" },
          h("p", {}, h("strong", {}, quando(s.starts_at)), " · " + s.duration_min + " min ", selo(formato(s.mode))),
          futura ? (s.mode === "online"
            ? h("p", {}, linkSeguro(s.meeting_link) ? h("a", { href: s.meeting_link, target: "_blank", rel: "noopener noreferrer" }, "Entrar na chamada") : "O link da chamada aparecerá aqui.")
            : h("p", {}, s.location || "Endereço a confirmar com a psicóloga."))
          : h("p", { class: "meta" }, s.status === "agendada" ? "Aguardando registro" : situacoes[s.status]));
      }
      return [h("div", { class: "caixa" }, h("h2", {}, "Próximas sessões"),
          proximas.length ? proximas.map(function (s) { return item(s, true); }) : h("p", {}, "Nenhuma sessão agendada.")),
        h("div", { class: "caixa" }, h("h2", {}, "Histórico"),
          antes.length ? antes.map(function (s) { return item(s, false); }) : h("p", {}, "Ainda não há sessões registradas.")),
        h("div", { class: "caixa" }, h("h2", {}, "Horários disponíveis"),
          livres.length ? livres.map(function (s) { return h("div", { class: "item" }, h("p", {}, quando(s.starts_at) + " ", selo(formato(s.mode)))); }) : h("p", {}, "Nenhum horário livre publicado."),
          h("p", { class: "meta" }, "Para marcar, remarcar ou cancelar, fale com a psicóloga pelo WhatsApp."))];
    },
    plano: async function () {
      var planos = await api.planos(pac.id), ciencias = await api.ciencias(pac.id);
      var freq = { semanal: "Semanal", quinzenal: "Quinzenal", mensal: "Mensal", a_combinar: "A combinar" };
      var modo = { online: "Online", presencial: "Presencial", hibrido: "Online e presencial" };
      var sit = { ativo: ["Ativo", "ok"], pausado: ["Pausado", "pend"], concluido: ["Concluído", ""] };
      if (!planos.length) return [h("div", { class: "caixa" }, "Nenhum plano de acompanhamento publicado até agora.")];
      return planos.map(function (x) {
        var visto = ciencias.filter(function (c) { return c.plan_id === x.id && c.version === x.version; })[0];
        return h("div", { class: "caixa" }, h("h2", {}, "Plano de acompanhamento"),
          h("p", {}, selo(sit[x.status][0], sit[x.status][1]), " Atualizado em " + data(x.updated_at)),
          h("dl", {}, [["Objetivo geral", x.goal], ["Frequência", freq[x.frequency]], ["Modalidade", modo[x.mode]],
              ["Marcos e revisões", x.milestones], ["Próxima revisão", x.next_review && data(x.next_review)], ["Orientações", x.guidance]]
            .filter(function (l) { return l[1]; }).map(function (l) { return [h("dt", {}, l[0]), h("dd", { class: "pre" }, l[1])]; })),
          visto ? h("p", {}, selo("Ciência registrada em " + dataHora(visto.acked_at), "ok"))
            : x.status !== "concluido" ? h("button", { class: "btn", type: "button", onclick: function () {
                tentar(async function () { await api.darCiencia(x.id, x.version); await desenhar(); }, "Ciência registrada.");
              } }, "Confirmo que li este plano") : null,
          h("p", { class: "meta" }, "Confirmar a leitura não é contrato nem promessa de resultado. Converse sobre o plano nas sessões."));
      });
    },
    contrato: async function () {
      if (!assinante()) return [h("div", { class: "vazio" }, pac.faixa === "adulto" ? "O contrato é visto e assinado pelo próprio paciente." : "O contrato é visto e assinado pelo responsável.")];
      var todos = await api.contratos(pac.id), atual = todos.filter(function (c) { return !c.superseded_at && c.status !== "draft"; })[0];
      var planos = (await api.servicos()).filter(function (s) { return s.is_active; });
      var valores = planos.length ? h("section", { "aria-label": "Planos e valores" }, h("h3", {}, "Planos e valores"), CT.planos(planos),
        h("p", { class: "meta" }, "O que vale para o seu atendimento é o que está no seu contrato.")) : null;
      async function visao(c) {
        var f = await CT.folha(c);
        return [f, h("div", { class: "acoes" }, claro("Imprimir ou salvar em PDF", function () { CT.imprimir(f); }))];
      }
      var antigos = todos.filter(function (c) { return c !== atual && c.status !== "draft" && c.signed_at; });
      var historico = [];
      for (var c of antigos) {
        var v = await visao(c);
        historico.push(h("details", {}, h("summary", {}, "Versão " + c.version + " · assinada em " + CT.dataHora(c.signed_at) + (c.status === "voided" ? " · invalidada" : "")), v));
      }
      var anteriores = historico.length ? h("div", { class: "caixa" }, h("h3", {}, "Versões anteriores"), historico) : null;
      if (!atual) return [h("div", { class: "vazio" }, h("p", {}, h("strong", {}, "Nenhum contrato para assinar agora.")),
        h("p", {}, "Quando a psicóloga emitir o contrato, ele aparece aqui.")), anteriores, valores];
      var cabeca = h("p", {}, "Versão " + atual.version + " ", CT.selo(atual.status),
        atual.signed_at ? " em " + CT.dataHora(atual.signed_at) : "");
      var partes = [cabeca].concat(await visao(atual));
      if (atual.status === "pending_signature") partes.push(formAssinatura(atual));
      return partes.concat([anteriores, valores]);
    },
    documentos: async function () {
      var pend = await api.pendentes(pac.id), ac = await api.aceites(pac.id), dc = await api.emitidos(pac.id);
      var ct = assinante() ? (await api.contratos(pac.id)).filter(function (c) { return !c.superseded_at; })[0] : null;
      var itens = [];
      if (ct) itens.push(h("div", { class: "item" }, h("p", {}, h("strong", {}, "Contrato de atendimento "),
        ct.contract_signatures.length ? selo("Assinado em " + dataHora(ct.contract_signatures[0].signed_at), "ok") : selo("Pendente", "pend")),
        h("button", { class: "btn claro", type: "button", onclick: function () { aba = "contrato"; dizer(""); tentar(desenhar); } }, ct.contract_signatures.length ? "Ver contrato" : "Ler e assinar")));
      ac.forEach(function (a) {
        var v = a.consent_versions;
        itens.push(h("div", { class: "item" }, h("p", {}, h("strong", {}, v.title + " "),
          a.revoked_at ? selo("Revogado", "pend") : selo("Assinado em " + dataHora(a.accepted_at), "ok")),
          h("details", {}, h("summary", {}, "Ler · versão " + v.version + (v.active ? "" : " (substituída)")), h("p", { class: "pre" }, v.body))));
      });
      dc.forEach(function (d) {
        itens.push(h("div", { class: "item" }, h("p", {}, h("strong", {}, d.title + " "), selo("Disponível")),
          h("details", {}, h("summary", {}, "Ler · " + d.kind + " · " + data(d.published_at)), h("p", { class: "pre" }, d.body))));
      });
      return pend.map(function (d) {
        return form(function () { return tentar(async function () { await api.aceitar(pac.id, d.id); await desenhar(); }, "Aceite registrado."); },
          h("h3", {}, d.title + " "), h("p", {}, selo("Pendente", "pend"), " Versão " + d.version),
          h("div", { class: "doc", tabindex: 0 }, d.body),
          h("label", {}, h("input", { type: "checkbox", required: true }), "Li, entendi e concordo."),
          botao("Registrar aceite"));
      }).concat([h("div", { class: "caixa" }, h("h2", {}, "Meus documentos"),
        itens.length ? itens : h("p", {}, pend.length ? "Assine os documentos pendentes acima." : "Nenhum documento publicado ainda."))]);
    },
    anamnese: async function () {
      var b = await bloqueio(); if (b) return [b];
      var a = await api.anamnese(pac.id), lista = perguntas[pac.relacao];
      if (a && a.status === "enviada") return [h("div", { class: "caixa" }, h("h2", {}, "Anamnese enviada"),
        h("p", { class: "meta" }, "Em " + data(a.submitted_at) + ". Para corrigir algo, converse na sessão."),
        lista.map(function (q) { return [h("h3", {}, q[1]), h("p", { class: "pre" }, a.answers[q[0]] || "Não respondido")]; }).flat())];
      var existe = !!a, resp = (a && a.answers) || {};
      return [form(function (d, clicado) {
          var status = clicado && clicado.value === "enviar" ? "enviada" : "rascunho";
          if (status === "enviada" && !confirm("Depois de enviar não será possível editar. Enviar?")) return;
          var r = {}; lista.forEach(function (q) { r[q[0]] = d.get(q[0]).trim(); });
          return tentar(async function () {
            await api.salvarAnamnese(pac.id, existe, r, status); existe = true;
            if (status === "enviada") await desenhar();
          }, status === "enviada" ? "Anamnese enviada." : "Rascunho salvo.");
        },
        h("h2", {}, "Anamnese inicial"),
        h("p", {}, "Responda o que se sentir à vontade. Nada é obrigatório, e assuntos delicados podem ficar para a sessão."),
        lista.map(function (q) { return campo(q[1], h("textarea", { name: q[0], maxlength: 2000 }, resp[q[0]] || "")); }),
        h("p", {}), botao("Salvar rascunho", { value: "rascunho" }), botao("Enviar", { value: "enviar" }))];
    },
    diario: async function () {
      var b = await bloqueio(); if (b) return [b];
      function escala(nome, rotulos, inicio) {
        return h("select", { name: nome, required: true }, h("option", { value: "" }, "Escolha"),
          rotulos.map(function (t, i) { return h("option", { value: i + inicio }, t); }));
      }
      return [form(function (d) {
          return tentar(async function () {
            await api.novoCheckin(pac.id, { mood: +d.get("mood"), anxiety: +d.get("anxiety"), sleep: +d.get("sleep"), note: d.get("note").trim() || null });
            await desenhar();
          }, "Registro salvo. Ele não é lido em tempo real.");
        },
        h("h2", {}, pac.relacao === "responsavel" ? "Como você tem percebido os últimos dias" : "Como estou"),
        campo("Humor", escala("mood", ["1 · muito mal", "2 · mal", "3 · mais ou menos", "4 · bem", "5 · muito bem"], 1)),
        campo("Ansiedade (0 = nenhuma, 10 = máxima)", escala("anxiety", ["0","1","2","3","4","5","6","7","8","9","10"], 0)),
        campo("Sono", escala("sleep", ["1 · muito ruim", "2 · ruim", "3 · regular", "4 · bom", "5 · muito bom"], 1)),
        campo("Observação (opcional)", h("textarea", { name: "note", maxlength: 1000 })),
        h("p", { class: "meta" }, "Não use este campo para pedir ajuda urgente. Depois de salvo, o registro não pode ser editado."),
        botao("Salvar registro"))];
    },
    evolucao: async function () {
      var ck = await api.checkins(pac.id), sh = await api.compartilhado(pac.id), dc = await api.emitidos(pac.id);
      return [h("div", { class: "caixa" }, h("h2", {}, "Meus registros"),
          ck.length > 1 ? grafico(ck.slice().reverse()) : null,
          ck.length ? h("ul", {}, ck.slice(0, 10).map(function (c) {
            return h("li", {}, data(c.created_at) + ": humor " + c.mood + "/5, ansiedade " + c.anxiety + "/10, sono " + c.sleep + "/5" + (c.note ? ". " + c.note : ""));
          })) : h("p", {}, "Ainda não há registros."),
          h("p", { class: "meta" }, "São autorrelatos, não um diagnóstico nem uma medida de resultado.")),
        h("div", { class: "caixa" }, h("h2", {}, "Compartilhado pela psicóloga"),
          sh.length ? sh.map(function (s) { return [h("h3", {}, s.title), h("p", { class: "meta" }, data(s.session_date)), h("p", { class: "pre" }, s.body)]; }).flat()
                    : h("p", {}, "Nada compartilhado até agora.")),
        dc.length ? h("div", { class: "caixa" }, h("h2", {}, "Documentos"), dc.map(function (d) {
          return [h("h3", {}, d.title), h("p", { class: "meta" }, d.kind + " · " + data(d.published_at)), h("p", { class: "pre" }, d.body)];
        })) : null];
    },
    privacidade: async function () {
      var ac = await api.aceites(pac.id), pd = await api.pedidos(pac.id);
      return [h("div", { class: "caixa" }, h("h2", {}, "Meus aceites"), ac.length ? ac.map(function (a) {
          return h("p", {}, a.consent_versions.title + " (" + a.consent_versions.version + "), " + data(a.accepted_at) + " ",
            a.revoked_at ? "· revogado" : h("button", { class: "btn claro", type: "button", onclick: function () {
              if (confirm("Revogar bloqueia novos preenchimentos. O que já foi registrado segue os prazos legais de guarda. Continuar?"))
                tentar(async function () { await api.revogar(a.id); await desenhar(); }, "Aceite revogado. Avise a psicóloga.");
            } }, "Revogar"));
        }) : h("p", {}, "Nenhum aceite registrado.")),
        form(function (d) {
          return tentar(async function () { await api.novoPedido(pac.id, d.get("tipo"), d.get("texto").trim()); await desenhar(); }, "Pedido registrado.");
        },
          h("h2", {}, "Pedido sobre meus dados (LGPD)"),
          campo("Tipo", h("select", { name: "tipo" }, [["acesso","Acesso"],["copia","Cópia do prontuário"],["correcao","Correção"],["eliminacao","Eliminação"],["outro","Outro"]].map(function (o) { return h("option", { value: o[0] }, o[1]); }))),
          campo("Detalhes", h("textarea", { name: "texto", maxlength: 1000 })),
          h("p", {}), botao("Enviar pedido"),
          pd.map(function (p) { return h("p", { class: "meta" }, data(p.created_at) + " · " + p.kind + " · " + p.status + (p.response ? ": " + p.response : "")); }))];
    }
  };

  // Gráfico simples de humor (1 a 5), sem biblioteca externa
  function grafico(dados) {
    var ns = "http://www.w3.org/2000/svg";
    function s(tag, attrs, texto) {
      var el = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
      if (texto) el.textContent = texto;
      return el;
    }
    var g = s("svg", { viewBox: "0 0 340 180", class: "graf", role: "img", "aria-label": "Humor ao longo do tempo; valores listados abaixo" });
    function x(i) { return 30 + i * 290 / (dados.length - 1); }
    function y(v) { return 150 - (v - 1) * 32; }
    [1, 2, 3, 4, 5].forEach(function (v) {
      g.append(s("line", { x1: 30, x2: 320, y1: y(v), y2: y(v), stroke: "#c9d8e8" }), s("text", { x: 10, y: y(v) + 4, "font-size": 12, fill: "#43566b" }, String(v)));
    });
    g.append(s("polyline", { fill: "none", stroke: "#1b5287", "stroke-width": 3, points: dados.map(function (d, i) { return x(i) + "," + y(d.mood); }).join(" ") }));
    dados.forEach(function (d, i) { g.append(s("circle", { cx: x(i), cy: y(d.mood), r: 4, fill: "#0f2f52" })); });
    g.append(s("text", { x: 30, y: 175, "font-size": 12, fill: "#43566b" }, "Humor · " + data(dados[0].created_at)),
      s("text", { x: 320, y: 175, "font-size": 12, fill: "#43566b", "text-anchor": "end" }, data(dados[dados.length - 1].created_at)));
    return g;
  }

  (async function () {
    if (!api) return telaConfig();
    await tentar(async function () {
      var s = await api.sessao();
      if (!s) {
        if (!api.demo && /error_description=/.test(location.hash)) return irParaAcesso("O link expirou ou não é mais válido. Peça um novo.");
        return telaLogin();
      }
      if (api.precisaSenha) return telaSenha();
      await abrir();
    });
  })();
})();
