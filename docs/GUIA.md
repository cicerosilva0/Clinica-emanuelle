# Clínica Digital · versão 2 (React)

## 1. Diagnóstico e plano de migração

| Problema | Como ficou |
|---|---|
| Escala exagerada | `html` em 16px, títulos com `clamp()`, transições de 200ms, `prefers-reduced-motion` |
| Home distante da referência | Refeita: cabeçalho fixo, hero em duas colunas, serifa com destaques, seções alternadas, passos numerados, faixa final. Sem preços |
| Planos só listados | Cartões clicáveis no portal e no painel, que geram o contrato |
| Navegação centralizada | Menu lateral retrátil no computador e gaveta no celular |
| `#acesso` duplicado | Tela própria, sem botão extra de voltar |
| Contrato manual | Gerado na escolha do plano; checklist do que falta; assinado não se altera |
| 2FA | Removido do app e do banco |

**O que muda no repositório:** `index.html`, `assets/`, `portal/`, `painel/`, `privacidade.html`, `termos.html`, `_headers`, `.nojekyll` e `.assetsignore` saem. Entram `src/`, `public/`, `supabase/`, `package.json`, `vite.config.ts`, `wrangler.jsonc`. Os três `config.js` deixam de existir: a URL e a chave pública ficam em `.env.production`; CRP e WhatsApp do site público ficam em `src/site.ts`.

**Cloudflare Workers:** continua o mesmo Worker e o mesmo endereço. Agora há build (`npm run build`) e só a pasta `dist` é publicada. `not_found_handling: "single-page-application"` faz `/portal/...` e `/painel/...` abrirem o app. `/#acesso` continua valendo. `/privacidade.html` redireciona para `/privacidade`.

**Segurança sem 2FA:** a conta da psicóloga, que abre dados clínicos, passa a depender só de senha ou Google. Use uma senha longa e única ou entre com Google com a verificação em duas etapas ligada na própria conta Google (isso não aparece no app). Para voltar a exigir 2º fator no banco, há um comentário em `10_evolucao.sql` (seria preciso recriar a tela no app).

## 2. Banco (Supabase → SQL Editor)

Faça um backup antes.

1. **Obrigatório:** `supabase/10_evolucao.sql`, uma vez. Não apaga dados. Seu banco já tem 01 a 08.
2. **Opcional, apaga histórico:** `supabase/09_reset_contratos.sql`. Troque `'NAO'` por `'APAGAR-CONTRATOS'`. Apaga todos os contratos e assinaturas. Sem ele, o contrato já assinado continua vigente e essa pessoa não consegue escolher outro plano pelo portal.

Ajustes no esquema de contratos: apenas a coluna nova `contracts.requested_by` (rascunho nascido da escolha de plano, visível a quem assina). `contract_signatures` não muda.

Tabelas novas: `payments`, `practice_settings`, `module_items`. Colunas novas: `clinical_records` (procedimentos, combinados, para retomar) e `appointments` (série, repetição, falta cobrável). "Anotação só minha" usa `private_notes`, que só a psicóloga lê.

### Auth: como desligar o 2FA no projeto
- O Supabase não força 2FA sozinho no login por senha ou Google.
- Quem já cadastrou um autenticador precisa do código para **trocar senha ou e-mail**. Para remover o fator, execute a linha comentada no fim do `10_evolucao.sql`.
- Em Authentication → Multi-Factor, desative o cadastro de TOTP.
- Mantenha o cadastro público desligado (contas por convite).
- Em Authentication → URL Configuration, mantenha o endereço do site e os redirecionamentos `/`, `/portal/` e `/painel/`.

## 3. Build e publicação

Precisa de Node 22.

```bash
cd clinica-emanuelle
git checkout -b v2
git rm -r -q index.html privacidade.html termos.html _headers .nojekyll .assetsignore assets portal painel
unzip -o /caminho/clinica-emanuelle-v2.zip -d .
npm ci
npm run build
git add -A
git commit -m "feat: reconstrução em React"
```

Antes de enviar para o branch principal, no painel da Cloudflare (Workers & Pages → clinica-emanuelle → Settings → Build):
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Root directory: `/`

Depois faça o merge em `main` e o push. Se publicar pelo computador: `npx wrangler login` e `npm run deploy`.

**Variáveis (públicas, já no `.env.production`):** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave *publishable*). Tudo que começa com `VITE_` vai para o navegador: nunca coloque `service_role` ou `sb_secret_`.

Para testar localmente: `npm run dev` (acrescente `http://localhost:5173/` aos redirecionamentos do Supabase se for usar Google).

## 4. Primeiro uso
1. Entre como psicóloga → **Planos e perfil**: CRP real, endereço, cidade e chave Pix. Sem CRP e endereço nenhum contrato é liberado para assinatura.
2. Troque CRP e WhatsApp em `src/site.ts` e publique de novo.
3. Quando os textos estiverem revisados, remova o `noindex` do `index.html`.

## 5. Checklist de testes no ambiente real (só com pessoas fictícias)
- [ ] Home sem preços; textos em tamanho normal no computador e no celular.
- [ ] `/#acesso`: e-mail e senha, Google, "Esqueci a senha" e link de convite (define a senha). Nenhum pedido de código.
- [ ] Conta sem vínculo mostra a tela de vínculo; paciente que abre `/painel/` volta ao portal.
- [ ] Adulto: escolhe o plano → checklist → completa os dados → assina. O CPF precisa conferir com a ficha.
- [ ] Menor: responsável escolhe, informa nome e CPF e assina; o adolescente não vê o contrato nem escolhe plano.
- [ ] Depois de assinado: o plano fica travado no portal; no painel só dá para emitir nova versão ou invalidar com justificativa.
- [ ] Imprimir/salvar PDF: sai só a folha do contrato, com o código SHA-256.
- [ ] Agenda: série semanal e quinzenal, horário livre destacado, mensagem de disponibilidade.
- [ ] Registro de sessão: "Para retomar" aparece no topo da ficha.
- [ ] "Anotação só minha" não aparece no portal.
- [ ] Modo discreto: nomes viram iniciais, valores e textos somem.
- [ ] Fechamento: realizadas + faltas cobráveis, mensagem com Pix, confirmar pagamento.
- [ ] Recibos: CPF, data, valor, responsável no caso de menor; copiar; "já emitido" (não pode ser excluído).
- [ ] Celular: menu em gaveta, sem rolagem lateral.
- [ ] Reset (opcional): sem trocar `'NAO'`, nada é apagado.

## 6. Antes de dados reais
Titularidade das contas em nome da Emanuelle, plano e backups do Supabase, textos jurídicos e cláusulas revisados, e teste de permissões (RLS) no ambiente real.
