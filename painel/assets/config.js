/* Mesmos valores nos TRÊS arquivos: assets/config.js, portal/assets/config.js e painel/assets/config.js.
   SUPABASE_ANON_KEY é somente a chave PÚBLICA (sb_publishable_... ou a antiga anon).
   NUNCA coloque aqui uma chave secreta (sb_secret_...) nem a service_role. */
(function () {
  var SUPABASE_URL = "https://thmxrszvniqnxexptbbd.supabase.co";
  var SUPABASE_ANON_KEY = "sb_publishable_7zgJ-Lad9hlVyHhiqNzAag_Wc7WmUPs";
  window.PORTAL = { url: SUPABASE_URL, key: SUPABASE_ANON_KEY };
})();
