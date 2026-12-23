/* Demonstração: pessoas fictícias, só em memória. Nada é enviado a servidor. */
window.dadosDemo = function () {
  var logado = false, aal = "aal1", seq = 10, agora = function () { return new Date().toISOString(); };
  var pac = [
    { id: "1", codigo: "P-DEMO0001", faixa: "adulto", situacao: "ativo", nome: "Pessoa Fictícia Adulta" },
    { id: "2", codigo: "P-DEMO0002", faixa: "adolescente", situacao: "ativo", nome: "Adolescente Fictício" }
  ];
  var bd = {}; // por paciente e tipo
  function l(p, t) { return (bd[p + t] = bd[p + t] || []); }
  l("2", "vin").push({ id: "a", user_id: "u1", email: "adolescente@example.com", relation: "titular" },
    { id: "b", user_id: "u2", email: "responsavel@example.com", relation: "responsavel" });
  l("2", "ck").push({ created_by: "u1", mood: 3, anxiety: 6, sleep: 2, note: "Exemplo fictício", created_at: agora() });
  l("2", "ana").push({ created_by: "u2", answers: { motivo: "Exemplo fictício" }, submitted_at: agora() });
  var termos = [{ kind: "tcle", version: "demo", title: "TCLE (demonstração)", active: true, published_at: agora() }];
  function ok(v) { return Promise.resolve(v); }
  function add(p, t, d) { var x = Object.assign({ id: String(++seq), created_at: agora(), published_at: agora() }, d); l(p, t).unshift(x); return ok(x); }
  function mapa(t) { return function (p) { return ok(l(p, t)); }; }
  function marcar(id) { Object.values(bd).forEach(function (a) { a.forEach(function (x) { if (x.id === id) x.revoked_at = agora(); }); }); return ok(); }
  function em(dias, h) { var d = new Date(Date.now() + dias * 864e5); d.setHours(h, 0, 0, 0); return d.toISOString(); }
  var hor = [{ id: "h1", starts_at: em(1, 10), duration_min: 50, mode: "online", status: "agendada", patient_id: "1", meeting_link: null, location: null },
    { id: "h2", starts_at: em(1, 14), duration_min: 50, mode: "presencial", status: "livre", patient_id: null, meeting_link: null, location: "Sala de exemplo" }];
  function ordem(a) { return a.slice().sort(function (x, y) { return x.starts_at.localeCompare(y.starts_at); }); }
  var tab = { shared_evolution: "res", shared_documents: "doc" };
  return {
    demo: true, precisaSenha: false,
    sessao: function () { return ok(logado ? {} : null); },
    entrar: function () { logado = true; return ok(); },
    sair: function () { logado = false; aal = "aal1"; return ok(); },
    papel: function () { return ok("psicologa"); },
    rota: function () { return ok("psicologa"); },
    nivel: function () { return ok(aal); },
    fatores: function () { return ok({ totp: [{ id: "f" }], all: [] }); },
    verificar: function (id, c) { if (!/^\d{6}$/.test(c)) return Promise.reject(new Error("codigo")); aal = "aal2"; return ok(); },
    pacientes: function () { return ok(pac.slice()); },
    criarPaciente: function (n, f) { var id = String(++seq); pac.push({ id: id, codigo: "P-DEMO" + id, faixa: f, situacao: "ativo", nome: n }); return ok(id); },
    situacao: function (p, v) { pac.forEach(function (x) { if (x.id === p) x.situacao = v; }); return ok(); },
    identidade: function (p) { return ok(l(p, "id")[0] || { full_name: pac.filter(function (x) { return x.id === p; })[0].nome }); },
    salvarIdentidade: function (p, d) { bd[p + "id"] = [d]; return ok(); },
    vinculos: mapa("vin"),
    vincular: function (p, e, r) { return add(p, "vin", { email: e, relation: r, user_id: e }); },
    encerrarVinculo: marcar,
    aceites: mapa("ace"), anamneses: mapa("ana"), checkins: mapa("ck"),
    prontuario: mapa("pro"), registrar: function (p, d) { return add(p, "pro", d); },
    notas: mapa("not"), anotar: function (p, t) { return add(p, "not", { content: t }); },
    resumos: mapa("res"), emitidos: mapa("doc"),
    publicar: function (t, p, d) { return add(p, tab[t], d); },
    retirar: function (t, id) { return marcar(id); },
    horarios: function (de, ate) { return ok(ordem(hor.filter(function (x) { return x.starts_at >= de && x.starts_at < ate; }))); },
    proximo: function () { return ok(ordem(hor.filter(function (x) { return x.status === "agendada" && x.starts_at >= agora(); }))[0] || null); },
    sessoes: function (p) { return ok(ordem(hor.filter(function (x) { return x.patient_id === p; })).reverse()); },
    criarHorarios: function (l) { l.forEach(function (x) { hor.push(Object.assign({ id: "h" + (++seq) }, x)); }); return ok(); },
    salvarHorario: function (id, d) { hor.forEach(function (x) { if (x.id === id) Object.assign(x, d); }); return ok(); },
    apagarHorario: function (id) { hor = hor.filter(function (x) { return x.id !== id; }); return ok(); },
    situacaoDocumentos: function () { return ok(pac.map(function (p) { return { patient_id: p.id, status: l(p.id, "ctr").length ? (p.faixa === "adulto" ? "pendente" : "aguardando_responsavel") : "sem_contrato", missing: [] }; })); },
    contasSemVinculo: function () { return ok([{ email: "novo@example.com", google: true, created_at: agora() }]); },
    planos: mapa("pla"), notasPlano: mapa("npl"), cienciasPlano: mapa("cie"),
    salvarPlano: function (p, id, d) { if (!id) return add(p, "pla", Object.assign({ version: 1 }, d)); var x = l(p, "pla").filter(function (y) { return y.id === id; })[0]; Object.assign(x, d); x.version++; return ok(x); },
    apagarPlano: function (id) { Object.keys(bd).forEach(function (k) { bd[k] = bd[k].filter(function (x) { return x.id !== id; }); }); return ok(); },
    salvarNotaPlano: function (p, id, t) { bd[p + "npl"] = l(p, "npl").filter(function (x) { return x.plan_id !== id; }).concat({ plan_id: id, content: t }); return ok(); },
    contratos: mapa("ctr"),
    servicos: function () { return ok([{ id: "plano-demo-1", name: "Sessão Individual (exemplo)", modality: "in_person", price_cents: 10000, billing_cycle: "per_session", duration_minutes: 50, is_active: true, sort_order: 1 }]); },
    salvarServico: function () { return ok(); },
    perfil: function () { return ok({ full_name: "Profissional Fictícia", crp: "00/00000", city: "Cidade de exemplo", address: "" }); },
    salvarPerfil: function () { return ok(); },
    salvarRascunho: function (p, d) {
      var a = l(p, "ctr").filter(function (c) { return c.status !== "draft"; });
      a.push({ id: "r" + p, version: a.length + 1, status: "draft", plan_id: d.plano, price_cents: d.valor, superseded_at: null, contract_signatures: [],
        rendered_text: "CONTRATO DE DEMONSTRAÇÃO\nVersão " + (a.length + 1) + "\n\n1. DO OBJETO\nTexto fictício, sem validade." });
      l(p, "ctr").splice.apply(l(p, "ctr"), [0, l(p, "ctr").length].concat(a));
      return ok({ faltas: [] });
    },
    emitir: function (id) { var a = l(id.slice(1), "ctr"); a.forEach(function (c) { if (c.status === "draft") { c.status = "pending_signature"; c.id = "c" + c.version + id.slice(1); } else c.superseded_at = agora(); }); return ok(); },
    invalidar: function () { return ok(); },
    pedidos: mapa("ped"), responder: function () { return ok(); },
    termos: function () { return ok(termos); },
    publicarTermo: function (d) { termos.forEach(function (t) { if (t.kind === d.kind) t.active = false; }); termos.unshift(Object.assign({ active: true, published_at: agora() }, d)); return ok(); }
  };
};
