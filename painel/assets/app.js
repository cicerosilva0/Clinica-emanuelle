(function () {
  var tela = document.getElementById("tela"), aviso = document.getElementById("aviso"),
      btSair = document.getElementById("sair");
  var cfg = window.PORTAL, configurado = !/SEU-PROJETO/.test(cfg.url) && !/SUBSTITUA/.test(cfg.key);
  var api = configurado ? window.dadosSupabase(cfg) : null;
  var pac = null, aba = "identificacao", nomes = false, dentro = false, relogio;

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
    catch (e) { console.error(e.code || e.name); dizer("Não foi possível concluir. Confira os dados e a conexão e tente de novo."); }
  }
  function data(s) { return new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("pt-BR"); }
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
  function telaLogin() {
    btSair.hidden = true;
    mostrar(form(function (d) { return tentar(async function () { await api.entrar(d.get("email"), d.get("senha")); await abrir(); }); },
      h("h2", {}, "Entrar"), api.demo ? h("p", { class: "msg" }, "Demonstração: qualquer e-mail, senha e código de 6 dígitos.") : null,
      campo("E-mail", entrada("email", "email", { required: true, autocomplete: "username" })),
      campo("Senha", entrada("senha", "password", { required: true, autocomplete: "current-password" })),
      h("p", {}), botao("Continuar")));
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
    mostrar(form(function (d) { return tentar(async function () { await api.verificar(id, d.get("codigo")); await abrir(); }); },
      h("h2", {}, "Verificação em duas etapas"),
      novo ? [h("p", {}, "Leia o código com um aplicativo autenticador. Guarde o acesso a ele: sem o 2º fator o painel não abre."),
        h("img", { class: "qr", src: novo.totp.qr_code, alt: "QR code do autenticador" }),
        h("p", { class: "meta" }, "Ou digite a chave: ", h("code", {}, novo.totp.secret))] : null,
      campo("Código de 6 dígitos", entrada("codigo", "text", { inputmode: "numeric", pattern: "[0-9]{6}", maxlength: 6, required: true, autocomplete: "one-time-code" })),
      h("p", {}), botao("Verificar")));
  }
  async function abrir() {
    btSair.hidden = false;
    if (await api.papel() !== "psicologa") { await api.sair(); telaLogin(); return dizer("Este acesso não é o da psicóloga."); }
    if (await api.nivel() !== "aal2") return telaMfa();
    dentro = true; renovar(); await telaLista();
  }
  async function sair(motivo) {
    clearTimeout(relogio); dentro = false; pac = null; nomes = false; mostrar();
    await api.sair(); telaLogin(); dizer(motivo);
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
    var busca = h("input", { type: "search", "aria-label": "Buscar por código ou nome", placeholder: "Buscar por código ou nome", oninput: filtrar });
    function filtrar() {
      var q = busca.value.toLowerCase();
      corpo.replaceChildren.apply(corpo, todos.filter(function (p) { return (p.codigo + " " + p.nome).toLowerCase().includes(q); }).map(function (p) {
        return h("tr", {}, h("td", {}, h("button", { type: "button", class: "btn claro", onclick: function () { pac = p; aba = "identificacao"; dizer(""); tentar(desenhar); } }, p.codigo)),
          h("td", {}, nomes ? p.nome : "••••••"), h("td", {}, p.faixa), h("td", {}, p.situacao));
      }));
    }
    filtrar();
    mostrar(caixa(h("h2", {}, "Pacientes"), busca,
        h("p", {}, claro(nomes ? "Ocultar nomes" : "Mostrar nomes", function () { nomes = !nomes; tentar(telaLista); }),
          claro("Documentos e termos", function () { tentar(telaTermos); })),
        h("table", {}, h("thead", {}, h("tr", {}, ["Código", "Nome", "Faixa", "Situação"].map(function (t) { return h("th", { scope: "col" }, t); }))), corpo)),
      form(function (d) { return tentar(async function () {
          await api.criarPaciente(d.get("nome").trim(), d.get("faixa"), d.get("nascimento") || null); await telaLista(); }, "Paciente cadastrado."); },
        h("h3", {}, "Novo paciente"), campo("Nome completo", entrada("nome", "text", { required: true, maxlength: 200 })),
        campo("Faixa", lista("faixa", faixas)), campo("Nascimento", entrada("nascimento", "date")), h("p", {}), botao("Cadastrar")));
  }

  // ---------- Termos globais ----------
  async function telaTermos() {
    var t = await api.termos();
    mostrar(claro("← Pacientes", function () { dizer(""); tentar(telaLista); }),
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
  var abas = { identificacao: "Identificação", acessos: "Acessos", respostas: "Anamnese e check-ins",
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
      var v = await api.vinculos(p), a = await api.aceites(p);
      return [caixa(h("h3", {}, "Quem acessa o portal"), v.length ? v.map(function (x) {
          return h("p", {}, x.email + " · " + x.relation + " ", x.revoked_at ? "· encerrado" : claro("Encerrar acesso", function () {
            if (confirm("Encerrar o acesso de " + x.email + "?")) depois(function () { return api.encerrarVinculo(x.id); }, "Acesso encerrado."); }));
        }) : h("p", {}, "Ninguém vinculado.")),
        form(function (d) { return depois(function () { return api.vincular(p, d.get("email"), d.get("relacao")); }, "Vínculo criado."); },
          h("h3", {}, "Vincular conta"), h("p", { class: "meta" }, "Envie antes o convite em Authentication > Users, no Supabase. Confira o vínculo legal do responsável."),
          campo("E-mail da conta", entrada("email", "email", { required: true })),
          campo("Relação", lista("relacao", pac.faixa === "crianca" ? [["responsavel", "Responsável"]] : [["titular", "Titular"], ["responsavel", "Responsável"]])),
          h("p", {}), botao("Vincular")),
        caixa(h("h3", {}, "Aceites"), a.length ? a.map(function (x) {
          return h("p", {}, x.consent_versions.title + " · " + x.consent_versions.version + " · " + quem(v, x.user_id) + " · " + data(x.accepted_at) + (x.revoked_at ? " · revogado" : ""));
        }) : h("p", {}, "Nenhum aceite."))];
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
