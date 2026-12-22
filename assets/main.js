(function () {
  var s = window.SITE;
  if (!s) return;
  document.querySelectorAll("[data-site]").forEach(function (el) {
    el.textContent = s[el.dataset.site];
  });
  var exemplo = s.whatsapp === s.whatsappExemplo;
  var url = "https://wa.me/" + s.whatsapp + "?text=" + encodeURIComponent(s.mensagem);
  document.querySelectorAll("[data-zap]").forEach(function (a) {
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.addEventListener("click", function (e) {
      if (exemplo) {
        e.preventDefault();
        alert("Número de exemplo. Troque o WhatsApp em assets/config.js antes de publicar.");
      }
    });
  });
  var botao = document.querySelector(".menu");
  var nav = document.querySelector("nav");
  if (!botao || !nav) return;
  function abrir(sim) {
    nav.classList.toggle("aberto", sim);
    botao.setAttribute("aria-expanded", sim);
  }
  botao.addEventListener("click", function () { abrir(!nav.classList.contains("aberto")); });
  nav.addEventListener("click", function (e) { if (e.target.tagName === "A") abrir(false); });
})();
