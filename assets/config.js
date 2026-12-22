/* DADOS EDITÁVEIS DO SITE
   Altere somente os valores entre aspas. */
window.SITE = {
  nome: "Emanuelle Modesto",
  crp: "00/00000",              // TROCAR pelo número real do registro
  cidade: "Juazeiro do Norte – CE",
  whatsapp: "5588999999999",    // TROCAR: 55 + DDD + número, só dígitos
  whatsappExemplo: "5588999999999", // não altere: bloqueia o envio ao número de exemplo
  mensagem: "Olá! Gostaria de informações sobre agendamento.",

  // ÁREA DE ACESSO. Enquanto houver os valores de exemplo, o botão "Entrar" fica desativado.
  SUPABASE_URL: "https://thmxrszvniqnxexptbbd.supabase.co",
  // Somente a chave PÚBLICA (sb_publishable_... ou a antiga anon). NUNCA a service_role ou sb_secret_.
  SUPABASE_ANON_KEY: "sb_publishable_7zgJ-Lad9hlVyHhiqNzAag_Wc7WmUPs",
  // Os destinos precisam estar no MESMO endereço (origem) deste site, ou o login será pedido de novo.
  // Sem barra no início: o site fica em /Clinica-emanuelle/.
  REDIRECT: {
    admin: "painel/",
    paciente: "portal/"
  }
};
