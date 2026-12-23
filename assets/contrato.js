/* Utilidades do contrato e dos planos, usadas pelo portal e pelo painel.
   O texto do contrato vem pronto do banco: aqui só é exibido, conferido e impresso. */
window.CT = (function () {
  var FUSO = "America/Fortaleza";
  function el(tag, classe) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    [].slice.call(arguments, 2).forEach(function (c) { if (c != null && c !== false) e.append(c); });
    return e;
  }
  function brl(c) { return (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
  function reais(c) { return (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }); }
  function centavos(t) {
    var s = String(t).replace(/[^\d,.]/g, "");
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    var n = Math.round(parseFloat(s) * 100);
    return isFinite(n) ? n : null;
  }
  function digitos(t) { return String(t || "").replace(/\D/g, ""); }
  function cpfMascara(t) {
    return digitos(t).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  function cpfValido(t) {
    var d = digitos(t);
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    return [9, 10].every(function (n) {
      var s = 0;
      for (var i = 0; i < n; i++) s += +d[i] * (n + 1 - i);
      return ((s * 10) % 11) % 10 === +d[n];
    });
  }
  function mascarar(input) {
    input.setAttribute("inputmode", "numeric");
    input.addEventListener("input", function () { input.value = cpfMascara(input.value); });
    return input;
  }
  async function sha256(texto) {
    var b = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
    return [].map.call(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }
  function dataHora(s) { return new Date(s).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" }); }

  var situacoes = { draft: ["Rascunho", ""], pending_signature: ["Aguardando assinatura", "pend"], signed: ["Assinado", "ok"], voided: ["Invalidado", "pend"] };
  function selo(status) { return el("span", "selo " + situacoes[status][1], situacoes[status][0]); }

  // Folha em fonte serifada. Devolve o elemento já com o hash calculado.
  async function folha(c) {
    var raiz = el("article", "folha");
    String(c.rendered_text || "").split("\n\n").forEach(function (bloco, i) {
      var linhas = bloco.split("\n");
      if (i === 0 && /^CONTRATO/.test(linhas[0])) {
        raiz.append(el("h3", "folha-titulo", linhas[0]), el("p", "folha-versao", linhas.slice(1).join(" ")));
      } else if (/^\d+\. /.test(linhas[0])) {
        raiz.append(el("h4", "", linhas[0]), el("p", "", linhas.slice(1).join("\n")));
      } else raiz.append(el("p", "", bloco));
    });
    var rodape = el("footer", "folha-aceite");
    if (c.status === "signed") {
      rodape.append(el("p", "", "Aceite eletrônico" + (c.signer_name ? " de " + c.signer_name : "") +
        (c.signer_cpf_last4 ? " (CPF final " + c.signer_cpf_last4 + ")" : "") + (c.signed_at ? " em " + dataHora(c.signed_at) : "") + "."));
    } else if (c.status === "voided") {
      rodape.append(el("p", "", "Contrato invalidado. " + (c.void_reason || "")));
    } else {
      rodape.append(el("p", "", (c.status === "draft" ? "PRÉVIA DE RASCUNHO, sem validade. " : "") + "Assinatura por aceite eletrônico na conta autenticada."));
    }
    rodape.append(el("p", "folha-hash", "Integridade (SHA-256): " + await sha256(c.rendered_text || "")));
    raiz.append(rodape);
    return raiz;
  }

  // Imprime só a folha; no diálogo do navegador dá para salvar em PDF.
  function imprimir(f) {
    var area = el("div", "", f.cloneNode(true));
    area.id = "impressao";
    var velha = document.getElementById("impressao");
    if (velha) velha.remove();
    document.body.append(area);
    window.addEventListener("afterprint", function () { area.remove(); }, { once: true });
    window.print();
  }

  var tracos = {
    in_person: "M12 21s-6-5.4-6-10a6 6 0 0 1 12 0c0 4.6-6 10-6 10z M12 9a2 2 0 1 0 0 4a2 2 0 0 0 0-4z",
    online: "M3 5h18v11H3z M8 20h8 M12 16v4",
    package: "M12 3l9 5-9 5-9-5z M3 13l9 5 9-5",
    recurring: "M4 11a8 8 0 0 1 14-5l2 2 M20 4v4h-4 M20 13a8 8 0 0 1-14 5l-2-2 M4 20v-4h4"
  };
  var modalidades = { in_person: "Presencial", online: "Online", package: "Pacote", recurring: "Recorrente" };
  function icone(m) {
    var ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "micro");
    p.setAttribute("d", tracos[m] || tracos.in_person);
    s.append(p);
    return el("span", "insignia", s);
  }
  var ciclos = { per_session: "por sessão", monthly: "por mês", evaluation: "avaliação" };
  // Grade assimétrica de planos: o preço em destaque, o ícone só indica a modalidade.
  function planos(lista, extra) {
    return el.apply(null, ["div", "planos"].concat(lista.map(function (s) {
      var detalhe = ciclos[s.billing_cycle] + (s.sessions_per_cycle ? " · " + s.sessions_per_cycle + " sessões" : "") + " · " + s.duration_minutes + " min";
      return el("article", "plano" + (s.is_active ? "" : " inativo"),
        el("div", "linha-icone", icone(s.modality), el("div", "",
          el("h4", "", s.name), el("p", "meta", modalidades[s.modality] + (s.is_active ? "" : " · desativado")))),
        el("p", "preco", brl(s.price_cents)), el("p", "meta", detalhe), extra ? extra(s) : null);
    })));
  }

  return { brl: brl, reais: reais, centavos: centavos, cpfMascara: cpfMascara, cpfValido: cpfValido, mascarar: mascarar,
    sha256: sha256, dataHora: dataHora, selo: selo, folha: folha, imprimir: imprimir, icone: icone, planos: planos, modalidades: modalidades };
})();
