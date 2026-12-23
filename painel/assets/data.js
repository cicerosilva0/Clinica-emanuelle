/* Acesso ao Supabase pelo painel. Quem autoriza é o banco (RLS + 2º fator). Só chave publishable. */
window.dadosSupabase = function (cfg, opcoes) {
  var inicio = typeof location === "undefined" ? "" : location.hash;
  var sb = window.supabase.createClient(cfg.url, cfg.key, opcoes ||
    { auth: { storage: window.sessionStorage, detectSessionInUrl: true, flowType: "implicit" } });
  async function r(consulta) {
    var res = await consulta;
    if (res.error) throw res.error;
    return res.data;
  }
  function de(tabela, p, colunas, ordem) {
    return r(sb.from(tabela).select(colunas).eq("patient_id", p).order(ordem, { ascending: false }));
  }
  return {
    precisaSenha: /type=(invite|recovery)/.test(inicio),
    sessao: async function () { return (await r(sb.auth.getSession())).session; },
    entrar: function (email, senha) { return r(sb.auth.signInWithPassword({ email: email, password: senha })); },
    sair: function () { return sb.auth.signOut(); },
    rota: function () { return r(sb.rpc("my_route")); },
    entrarGoogle: function () {
      return r(sb.auth.signInWithOAuth({ provider: "google",
        options: { redirectTo: location.origin + "/painel/", queryParams: { prompt: "select_account" } } }));
    },
    novaSenha: function (senha) { return r(sb.auth.updateUser({ password: senha })); },
    papel: async function () {
      var s = await this.sessao();
      return (await r(sb.from("profiles").select("role").eq("id", s.user.id).single())).role;
    },
    nivel: async function () { return (await r(sb.auth.mfa.getAuthenticatorAssuranceLevel())).currentLevel; },
    fatores: async function () { return await r(sb.auth.mfa.listFactors()); },
    inscrever: async function () {
      var f = await this.fatores(); // descarta inscrições que ficaram pela metade
      for (var x of f.all.filter(function (i) { return i.status !== "verified"; }))
        await r(sb.auth.mfa.unenroll({ factorId: x.id }));
      return r(sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Painel " + Date.now() }));
    },
    verificar: function (id, codigo) { return r(sb.auth.mfa.challengeAndVerify({ factorId: id, code: codigo })); },

    pacientes: async function () {
      var linhas = await r(sb.from("patients").select("id,code,age_group,status,patient_identity(full_name)").order("created_at"));
      return linhas.map(function (p) {
        var i = p.patient_identity;
        return { id: p.id, codigo: p.code, faixa: p.age_group, situacao: p.status,
          nome: (i && (Array.isArray(i) ? i[0] && i[0].full_name : i.full_name)) || "" };
      });
    },
    criarPaciente: function (nome, faixa, nascimento) { return r(sb.rpc("create_patient", { p_name: nome, p_age: faixa, p_birth: nascimento })); },
    situacao: function (p, v) { return r(sb.from("patients").update({ status: v }).eq("id", p).select("id").single()); },
    identidade: function (p) { return r(sb.from("patient_identity").select("*").eq("patient_id", p).single()); },
    salvarIdentidade: function (p, d) { return r(sb.from("patient_identity").update(d).eq("patient_id", p).select("patient_id").single()); },
    vinculos: function (p) { return r(sb.rpc("list_access", { p_patient: p })); },
    vincular: function (p, email, relacao) { return r(sb.rpc("link_access", { p_patient: p, p_email: email, p_relation: relacao })); },
    encerrarVinculo: function (id) { return r(sb.from("patient_access").update({ revoked_at: new Date().toISOString() }).eq("id", id).select("id").single()); },
    aceites: function (p) { return de("consents", p, "user_id,accepted_at,revoked_at,consent_versions(title,version)", "accepted_at"); },
    anamneses: function (p) { return de("anamneses", p, "created_by,answers,submitted_at", "submitted_at"); },
    checkins: function (p) { return de("checkins", p, "created_by,mood,anxiety,sleep,note,created_at", "created_at"); },
    prontuario: function (p) { return de("clinical_records", p, "id,session_date,content,addendum_of,created_at", "created_at"); },
    registrar: function (p, d) { return r(sb.from("clinical_records").insert(Object.assign({ patient_id: p }, d))); },
    notas: function (p) { return de("private_notes", p, "id,content,created_at", "created_at"); },
    anotar: function (p, texto) { return r(sb.from("private_notes").insert({ patient_id: p, content: texto })); },
    resumos: function (p) { return de("shared_evolution", p, "id,audience,title,published_at,revoked_at", "published_at"); },
    emitidos: function (p) { return de("shared_documents", p, "id,audience,kind,title,published_at,revoked_at", "published_at"); },
    publicar: function (tabela, p, d) { return r(sb.from(tabela).insert(Object.assign({ patient_id: p }, d))); },
    retirar: function (tabela, id) { return r(sb.from(tabela).update({ revoked_at: new Date().toISOString() }).eq("id", id).select("id").single()); },
    horarios: function (de, ate) { return r(sb.from("appointments").select("*").gte("starts_at", de).lt("starts_at", ate).order("starts_at")); },
    proximo: async function () { return (await r(sb.from("appointments").select("*").eq("status", "agendada").gte("starts_at", new Date(Date.now() - 36e5).toISOString()).order("starts_at").limit(1)))[0] || null; },
    sessoes: function (p) { return de("appointments", p, "*", "starts_at"); },
    criarHorarios: function (lista) { return r(sb.from("appointments").insert(lista)); },
    salvarHorario: function (id, d) { return r(sb.from("appointments").update(d).eq("id", id).select("id").single()); },
    apagarHorario: function (id) { return r(sb.from("appointments").delete().eq("id", id).select("id").single()); },
    situacaoDocumentos: function () { return r(sb.rpc("document_status")); },
    contratos: function (p) { return de("contracts", p, "*,contract_signatures(user_id,signed_at)", "version"); },
    servicos: function () { return r(sb.from("service_plans").select("*").order("sort_order").order("name")); },
    salvarServico: function (id, d) {
      var t = sb.from("service_plans");
      return r(id ? t.update(Object.assign({ updated_at: new Date().toISOString() }, d)).eq("id", id).select("id").single() : t.insert(d).select("id").single());
    },
    perfil: function () { return r(sb.from("professional_profile").select("*").single()); },
    salvarPerfil: function (d) { return r(sb.from("professional_profile").update(Object.assign({ updated_at: new Date().toISOString() }, d)).eq("id", true).select("id").single()); },
    salvarRascunho: function (p, d) {
      return r(sb.rpc("save_contract_draft", { p_patient: p, p_plan: d.plano, p_price_cents: d.valor, p_price_note: d.observacao,
        p_format: d.formato, p_start: d.inicio, p_hours: d.horas, p_extra: d.extra }));
    },
    emitir: function (id) { return r(sb.rpc("issue_contract", { p_contract: id })); },
    invalidar: function (id, motivo) { return r(sb.rpc("void_contract", { p_contract: id, p_reason: motivo })); },
    contasSemVinculo: function () { return r(sb.rpc("list_unlinked_accounts")); },
    planos: function (p) { return de("follow_up_plans", p, "*", "updated_at"); },
    notasPlano: function (p) { return r(sb.from("plan_private_notes").select("plan_id,content").eq("patient_id", p)); },
    cienciasPlano: function (p) { return de("plan_acknowledgements", p, "plan_id,user_id,version,acked_at", "acked_at"); },
    salvarPlano: async function (p, id, d) {
      var t = sb.from("follow_up_plans");
      return r(id ? t.update(d).eq("id", id).select("id").single() : t.insert(Object.assign({ patient_id: p }, d)).select("id").single());
    },
    apagarPlano: function (id) { return r(sb.from("follow_up_plans").delete().eq("id", id).select("id").single()); },
    salvarNotaPlano: function (p, id, texto) { return r(sb.from("plan_private_notes").upsert({ plan_id: id, patient_id: p, content: texto }, { onConflict: "plan_id" })); },
    pedidos: function (p) { return de("data_requests", p, "id,kind,message,status,response,created_at", "created_at"); },
    responder: function (id, status, texto) {
      return r(sb.from("data_requests").update({ status: status, response: texto,
        resolved_at: status === "concluida" ? new Date().toISOString() : null }).eq("id", id).select("id").single());
    },
    termos: function () { return r(sb.from("consent_versions").select("kind,version,title,active,published_at").order("published_at", { ascending: false })); },
    publicarTermo: function (d) { return r(sb.rpc("publish_document", { p_kind: d.kind, p_version: d.version, p_title: d.title, p_body: d.body })); }
  };
};
