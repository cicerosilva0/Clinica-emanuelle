/* Demonstração: dados fictícios somente em memória. Nada é enviado a servidor. */
window.dadosDemo = function () {
  var logado = false, anam = null;
  var docs = [
    { id: "1", title: "Política de Privacidade", version: "demo", body: "Texto de demonstração." },
    { id: "2", title: "Termo de Consentimento (TCLE)", version: "demo", body: "Texto de demonstração." },
    { id: "3", title: "Uso do portal", version: "demo", body: "O portal não é monitorado em tempo real." }
  ];
  var aceites = [], pedidos = [];
  function dia(n) { return new Date(Date.now() - n * 864e5).toISOString(); }
  var ck = [[4,3,4,1],[3,5,3,4],[3,6,3,8],[2,7,2,12]].map(function (a) {
    return { mood: a[0], anxiety: a[1], sleep: a[2], note: null, created_at: dia(a[3]) };
  });
  function ok(v) { return Promise.resolve(v); }
  return {
    demo: true, precisaSenha: false,
    sessao: function () { return ok(logado ? {} : null); },
    entrar: function () { logado = true; return ok(); },
    sair: function () { logado = false; return ok(); },
    contexto: function () { return ok({ papel: "paciente", pacientes: [{ id: "d", nome: "Pessoa Fictícia", relacao: "titular", faixa: "adulto" }] }); },
    pendentes: function () { return ok(docs.filter(function (d) { return !aceites.some(function (a) { return a.id === d.id && !a.revoked_at; }); })); },
    podeEscrever: function () { return this.pendentes().then(function (p) { return !p.length; }); },
    aceitar: function (p, id) {
      var d = docs.filter(function (x) { return x.id === id; })[0];
      aceites = aceites.filter(function (a) { return a.id !== id; });
      aceites.push({ id: id, accepted_at: dia(0), revoked_at: null, consent_versions: d });
      return ok();
    },
    anamnese: function () { return ok(anam); },
    salvarAnamnese: function (p, e, r, s) { anam = { answers: r, status: s, submitted_at: s === "enviada" ? dia(0) : null }; return ok(); },
    checkins: function () { return ok(ck); },
    novoCheckin: function (p, c) { ck.unshift(Object.assign({ created_at: dia(0) }, c)); return ok(); },
    compartilhado: function () { return ok([{ session_date: dia(5).slice(0, 10), title: "Resumo de exemplo", body: "Aqui aparece apenas o que a psicóloga decidir compartilhar." }]); },
    emitidos: function () { return ok([]); },
    aceites: function () { return ok(aceites); },
    revogar: function (id) { aceites.forEach(function (a) { if (a.id === id) a.revoked_at = dia(0); }); return ok(); },
    pedidos: function () { return ok(pedidos); },
    novoPedido: function (p, t) { pedidos.unshift({ kind: t, status: "aberta", created_at: dia(0) }); return ok(); }
  };
};
