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
  var tab = { shared_evolution: "res", shared_documents: "doc" };
  return {
    demo: true, precisaSenha: false,
    sessao: function () { return ok(logado ? {} : null); },
    entrar: function () { logado = true; return ok(); },
    sair: function () { logado = false; aal = "aal1"; return ok(); },
    papel: function () { return ok("psicologa"); },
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
    pedidos: mapa("ped"), responder: function () { return ok(); },
    termos: function () { return ok(termos); },
    publicarTermo: function (d) { termos.forEach(function (t) { if (t.kind === d.kind) t.active = false; }); termos.unshift(Object.assign({ active: true, published_at: agora() }, d)); return ok(); }
  };
};
