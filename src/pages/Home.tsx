import { useEffect, useState, type ReactNode } from "react";
import { Link } from "../lib/router";
import { useAviso } from "../lib/ui";
import { SITE } from "../site";

const NAV: [string, string][] = [["sobre", "Sobre"], ["abordagem", "Abordagem"], ["cuidado", "O que acolho"], ["como", "Como funciona"], ["duvidas", "Dúvidas"]];

function Zap({ children, className = "btn" }: { children: ReactNode; className?: string }) {
  const avisar = useAviso();
  const exemplo = SITE.whatsapp === SITE.whatsappExemplo;
  return (
    <a className={className} target="_blank" rel="noopener noreferrer"
      href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(SITE.mensagem)}`}
      onClick={(e) => { if (exemplo) { e.preventDefault(); avisar("O número de WhatsApp ainda não foi configurado (src/site.ts).", true); } }}>
      {children}
    </a>
  );
}
const Cabeca = ({ sobre, children }: { sobre: string; children: ReactNode }) => (
  <div className="mb-8 max-w-2xl">
    <p className="eyebrow flex items-center gap-3"><span className="h-px w-8 bg-brand" />{sobre}</p>
    <h2 className="mt-2">{children}</h2>
  </div>
);
const Secao = ({ id, fundo = "", children }: { id?: string; fundo?: string; children: ReactNode }) => (
  <section id={id} className={`scroll-mt-20 py-16 lg:py-20 ${fundo}`}><div className="reveal mx-auto max-w-6xl px-5">{children}</div></section>
);

export default function Home({ ancora }: { ancora?: string }) {
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const els = document.querySelectorAll(".reveal");
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("on"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (ancora) document.getElementById(ancora)?.scrollIntoView(); setMenu(false); }, [ancora]);

  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:btn">Pular para o conteúdo</a>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <a href="#topo" className="leading-tight">
            <span className="block font-serif text-xl font-semibold text-navy">{SITE.nome}</span>
            <span className="block text-xs text-muted">Psicóloga · CRP {SITE.crp}</span>
          </a>
          <button type="button" className="btn-ghost !py-1.5 lg:hidden" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>Menu</button>
          <nav id="nav" aria-label="Principal" className={`${menu ? "flex" : "hidden"} absolute inset-x-0 top-full flex-col gap-1 border-b border-line bg-cream px-5 py-3 lg:static lg:flex lg:flex-row lg:items-center lg:gap-6 lg:border-0 lg:bg-transparent lg:p-0`}>
            {NAV.map(([id, t]) => <a key={id} href={`#${id}`} onClick={() => setMenu(false)} className="py-1 text-sm font-medium text-muted hover:text-navy">{t}</a>)}
            <Link href="/#acesso" className="py-1 text-sm font-semibold text-brand hover:text-navy">Área de acesso</Link>
            <Zap className="btn !py-2">Agendar</Zap>
          </nav>
        </div>
      </header>

      <main id="conteudo">
        <div id="topo" className="overflow-hidden">
          <div className="fade-in mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:py-20">
            <div>
              <p className="eyebrow">Psicologia clínica · {SITE.cidade}</p>
              <h1 className="mt-4">Um espaço seguro para <em>se ouvir</em> e se compreender</h1>
              <p className="mt-5 max-w-xl text-lg text-muted">Psicoterapia na Abordagem Centrada na Pessoa, presencial e on-line. O ponto de partida é a sua experiência, no seu tempo.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Zap>Agendar pelo WhatsApp</Zap>
                <a className="btn-ghost" href="#abordagem">Conhecer a abordagem</a>
              </div>
            </div>
            <figure className="relative mx-auto w-full max-w-sm">
              <div aria-hidden="true" className="blob absolute -inset-4 bg-mist" />
              <img src="/assets/retrato.svg" width="480" height="560" alt={`Espaço reservado para a foto de ${SITE.nome}`} className="blob relative aspect-[4/5] w-full object-cover" />
              <figcaption className="absolute -left-2 bottom-10 rounded-xl border border-line bg-white px-4 py-2 text-sm shadow-md"><b className="block text-navy">Presencial</b><span className="hint">{SITE.cidade}</span></figcaption>
              <div className="absolute -right-2 top-10 rounded-xl border border-line bg-white px-4 py-2 text-sm shadow-md"><b className="block text-navy">On-line</b><span className="hint">em local reservado</span></div>
            </figure>
          </div>
        </div>

        <Secao id="sobre" fundo="bg-white">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <Cabeca sobre="Sobre">Uma escuta que <em>acolhe</em> sem rótulos</Cabeca>
              <p>{SITE.nome} é psicóloga e trabalha com a Abordagem Centrada na Pessoa. O que é prioridade no processo se constrói a partir do que faz sentido para você.</p>
              <p className="mt-3">O sigilo é a regra, e os combinados são explicados antes de começar: frequência, honorários, limites do sigilo e forma de atendimento.</p>
            </div>
            <dl className="grid content-start gap-3 sm:grid-cols-2">
              {[["Registro profissional", `CRP ${SITE.crp}`], ["Abordagem", "Centrada na Pessoa (ACP)"], ["Onde atende", `${SITE.cidade} e on-line`], ["Formação", "[A preencher: curso, instituição e ano]"]].map(([a, b]) => (
                <div key={a} className="rounded-2xl border border-line bg-cream p-4 hover:border-brand">
                  <dt className="eyebrow !text-[0.68rem]">{a}</dt><dd className="mt-1 font-serif text-lg leading-snug text-navy">{b}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Secao>

        <Secao id="abordagem" fundo="bg-mist">
          <Cabeca sobre="Abordagem Centrada na Pessoa">Três atitudes que sustentam o <em>encontro</em></Cabeca>
          <p className="-mt-4 mb-8 max-w-2xl">Vertente humanista desenvolvida por Carl Rogers a partir da década de 1940. Em vez de roteiros rígidos, parte da ideia de que cada pessoa tem recursos para se compreender quando encontra uma relação segura.</p>
          <div className="grid gap-4 md:grid-cols-3">
            {[["Compreensão empática", "Escutar de perto o seu mundo interno, captando sentidos e emoções, sem julgar nem impor soluções."],
              ["Consideração positiva", "Acolher você como está neste momento, com respeito que não depende de corresponder a expectativas."],
              ["Congruência", "Ser genuína e transparente na relação, sem se esconder atrás de uma fachada profissional rígida."]].map(([t, p], i) => (
              <article key={t} className="card">
                <span className="font-serif text-3xl italic text-clay">{i + 1}</span>
                <h3 className="mt-2">{t}</h3><p className="mt-2 text-muted">{p}</p>
              </article>
            ))}
          </div>
        </Secao>

        <Secao id="cuidado">
          <Cabeca sobre="O que acolho">Momentos em que vale <em>cuidar de si</em></Cabeca>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[["Angústia e ansiedade", "Quando a preocupação ocupa o dia e o descanso fica difícil.", "from-sky-100 to-cream"],
              ["Luto e perdas", "Tempo e presença para atravessar ausências e mudanças.", "from-amber-100 to-mist"],
              ["Autoestima", "Rever a forma de se olhar e o que se cobra de si.", "from-mist to-sky-100"],
              ["Relações", "Conflitos, limites e vínculos que pedem atenção.", "from-cream to-sky-100"],
              ["Fases da vida", "Infância, adolescência, vida adulta e velhice.", "from-sky-100 to-amber-50"],
              ["Autoconhecimento", "O desejo de se conhecer melhor já é um motivo.", "from-amber-50 to-mist"]].map(([t, p, g]) => (
              <article key={t} className="group overflow-hidden rounded-2xl border border-line bg-white hover:-translate-y-0.5 hover:shadow-md">
                <div aria-hidden="true" className={`relative h-20 overflow-hidden bg-gradient-to-br ${g}`}><span className="blob absolute -right-6 -top-8 size-28 bg-white/60" /></div>
                <div className="p-5"><h3>{t}</h3><p className="mt-1 text-muted">{p}</p></div>
              </article>
            ))}
          </div>
          <p className="hint mt-6 max-w-2xl">Crianças e adolescentes são atendidos com autorização de responsável legal, e também são ouvidos sobre o processo.</p>
        </Secao>

        <Secao id="como" fundo="bg-white">
          <Cabeca sobre="Como funciona">Um caminho em <em>quatro passos</em></Cabeca>
          <ol className="grid gap-6 md:grid-cols-4">
            {[["Primeiro contato", "Você envia uma mensagem para saber sobre horários."], ["Acordo", "Combinamos frequência, sigilo e honorários e registramos contrato e consentimento."],
              ["Primeiras sessões", "Conversamos sobre o que traz você e o que espera do processo."], ["Acompanhamento", "O caminho é revisto em conjunto. Você pode encerrar quando quiser."]].map(([t, p], i) => (
              <li key={t} className="border-t-2 border-brand/30 pt-4">
                <span className="font-serif text-2xl italic text-clay">0{i + 1}</span>
                <h3 className="mt-1">{t}</h3><p className="mt-1 text-muted">{p}</p>
              </li>
            ))}
          </ol>
        </Secao>

        <Secao id="duvidas" fundo="bg-cream">
          <div className="grid gap-8 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
            <Cabeca sobre="Dúvidas">Antes de <em>começar</em></Cabeca>
            <div>
              {[["Preciso ter um problema específico para começar?", "Não. O desejo de se conhecer melhor já é um motivo."],
                ["O que é dito na sessão é sigiloso?", "O sigilo é a regra. Em situações excepcionais, previstas em lei ou no Código de Ética, pode ser preciso comunicar apenas o estritamente necessário."],
                ["O atendimento on-line serve para todos os casos?", "Nem sempre. A psicóloga avalia se o formato é adequado e, quando não for, orienta o presencial ou o encaminhamento."],
                ["Os pais ficam sabendo de tudo o que o filho diz?", "Não. Aos responsáveis é comunicado o essencial para promover medidas em benefício de quem é atendido."],
                ["Qual é o valor e a duração da sessão?", "São informados antes do início. Entre em contato para saber."]].map(([a, b]) => (
                <details key={a} className="border-b border-line py-3"><summary className="font-semibold text-navy">{a}</summary><p className="fade-in mt-2 text-muted">{b}</p></details>
              ))}
            </div>
          </div>
        </Secao>

        <section className="bg-navy py-16 text-white">
          <div className="reveal mx-auto max-w-3xl px-5 text-center">
            <h2 className="!text-white">Quando fizer sentido, <span className="italic text-amber-200">estarei aqui</span></h2>
            <p className="mt-3 text-sky-100">Use o WhatsApp para agendamento e informações. Evite relatar ali assuntos íntimos ou de saúde: ele não é monitorado em tempo real.</p>
            <Zap className="btn mt-6 !bg-white !text-navy hover:!bg-mist">Falar pelo WhatsApp</Zap>
          </div>
        </section>
      </main>

      <footer className="bg-[#0b2137] px-5 py-10 text-sm text-sky-100">
        <div className="mx-auto max-w-6xl space-y-2">
          <p><b>{SITE.nome}</b> · Psicóloga · CRP {SITE.crp} · {SITE.cidade}</p>
          <p>Este site é informativo e não substitui atendimento psicológico. Não é canal de urgência: em risco imediato, ligue SAMU 192. Apoio emocional: CVV 188.</p>
          <p><a className="underline" href="/privacidade.html">Política de Privacidade</a> · <a className="underline" href="/termos.html">Termos de Uso</a> · <Link className="underline" href="/#acesso">Área de acesso</Link></p>
        </div>
      </footer>
    </>
  );
}
