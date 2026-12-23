/* Acesso ao Supabase. As permissões são impostas pelo RLS no banco, não por este arquivo. */
window.dadosSupabase = function (cfg) {
  var inicio = location.hash; // convite ou recuperação chegam no hash
  var sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { storage: window.sessionStorage, detectSessionInUrl: true, flowType: "implicit" }
  });
  async function r(consulta) {
    var res = await consulta;
    if (res.error) throw res.error;
    return res.data;
  }
  return {
    precisaSenha: /type=(invite|recovery)/.test(inicio),
    sessao: async function () { return (await r(sb.auth.getSession())).session; },
    entrar: function (email, senha) { return r(sb.auth.signInWithPassword({ email: email, password: senha })); },
    sair: function () { return sb.auth.signOut(); },
    rota: function () { return r(sb.rpc("my_route")); },
    entrarGoogle: function () {
      return r(sb.auth.signInWithOAuth({ provider: "google",
        options: { redirectTo: location.origin + "/portal/", queryParams: { prompt: "select_account" } } }));
    },
    recuperar: function (email) { return r(sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    novaSenha: function (senha) { return r(sb.auth.updateUser({ password: senha })); },
    contexto: async function () {
      var s = await this.sessao();
      var perfil = await r(sb.from("profiles").select("role").eq("id", s.user.id).single());
      var vinculos = await r(sb.from("patient_access")
        .select("relation, patients(id, code, age_group, patient_identity(full_name))")
        .eq("user_id", s.user.id));
      return {
        email: s.user.email,
        papel: perfil.role,
        pacientes: vinculos.filter(function (v) { return v.patients; }).map(function (v) {
          var i = v.patients.patient_identity;
          return { id: v.patients.id, relacao: v.relation, faixa: v.patients.age_group,
            nome: (i && (Array.isArray(i) ? i[0] && i[0].full_name : i.full_name)) || v.patients.code };
        })
      };
    },
    pendentes: function (p) { return r(sb.rpc("pending_documents", { p_patient: p })); },
    podeEscrever: function (p) { return r(sb.rpc("can_write", { p_patient: p })); },
    aceitar: function (p, v) { return r(sb.from("consents").insert({ patient_id: p, version_id: v })); },
    anamnese: function (p) { return r(sb.from("anamneses").select("answers,status,submitted_at").eq("patient_id", p).maybeSingle()); },
    salvarAnamnese: function (p, existe, respostas, status) {
      var t = sb.from("anamneses");
      return r(existe
        ? t.update({ answers: respostas, status: status }).eq("patient_id", p).select("status").single()
        : t.insert({ patient_id: p, answers: respostas, status: status }));
    },
    checkins: function (p) { return r(sb.from("checkins").select("mood,anxiety,sleep,note,created_at").eq("patient_id", p).order("created_at", { ascending: false }).limit(30)); },
    novoCheckin: function (p, c) { return r(sb.from("checkins").insert(Object.assign({ patient_id: p }, c))); },
    compartilhado: function (p) { return r(sb.from("shared_evolution").select("title,body,session_date").eq("patient_id", p).order("session_date", { ascending: false })); },
    emitidos: function (p) { return r(sb.from("shared_documents").select("kind,title,body,published_at").eq("patient_id", p).order("published_at", { ascending: false })); },
    aceites: function (p) { return r(sb.from("consents").select("id,accepted_at,revoked_at,consent_versions(title,version,body,active)").eq("patient_id", p).order("accepted_at", { ascending: false })); },
    revogar: function (id) { return r(sb.rpc("revoke_consent", { p_consent: id })); },
    sessoes: function (p) { return r(sb.from("appointments").select("id,starts_at,duration_min,mode,status,meeting_link,location").eq("patient_id", p).order("starts_at", { ascending: false }).limit(100)); },
    livres: function () { return r(sb.from("appointments").select("id,starts_at,duration_min,mode,location").eq("status", "livre").gt("starts_at", new Date().toISOString()).order("starts_at").limit(20)); },
    contratos: function (p) { return r(sb.from("contracts").select("*,contract_signatures(signed_at)").eq("patient_id", p).order("version", { ascending: false })); },
    assinar: function (id, hash, nome, cpf) { return r(sb.rpc("sign_contract", { p_contract: id, p_hash: hash, p_name: nome, p_cpf: cpf })); },
    servicos: function () { return r(sb.from("service_plans").select("*").order("sort_order").order("name")); },
    planos: function (p) { return r(sb.from("follow_up_plans").select("id,goal,frequency,mode,status,milestones,next_review,guidance,version,updated_at").eq("patient_id", p).eq("published", true).order("updated_at", { ascending: false })); },
    ciencias: function (p) { return r(sb.from("plan_acknowledgements").select("plan_id,version,acked_at").eq("patient_id", p)); },
    darCiencia: function (id, versao) { return r(sb.rpc("ack_plan", { p_plan: id, p_version: versao })); },
    pedidos: function (p) { return r(sb.from("data_requests").select("kind,status,response,created_at").eq("patient_id", p).order("created_at", { ascending: false })); },
    novoPedido: function (p, tipo, texto) { return r(sb.from("data_requests").insert({ patient_id: p, kind: tipo, message: texto })); }
  };
};
