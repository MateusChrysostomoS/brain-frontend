# CHECKPOINT — funil de compra da Brain (TASK-115, parte do brain-frontend)

TASK-115, Plano 4 (de 5). Estado: **LOCAL** — commitado na branch `task/TASK-115-frontend-funnel` (base `main` `2c004f4`), **não** enviado,
**não** deployado. Nenhum objeto Stripe real foi criado e nenhum serviço real foi usado.
Especificação: `tasks/TASK-115/SPEC.md` (a seção 9 prevalece) e `tasks/TASK-115/PLAN_4_FRONTEND_FUNNEL.md`, no repo de orquestração BRAIN.

**Portão de lançamento fechado nesta branch.** `PRODUCT_LAUNCHED` (`app/(site)/_lib/launch.ts`) continua `false` aqui: os três planos da
secretarIA aparecem com preço, mas na landing o botão "Falar com a equipe" leva ao formulário de contato (`#contato`); só `/assinar` e
`/cadastro` mostram a lista de espera para um link direto de plano da secretarIA. A virada para `true` é um commit de uma linha em
**outra branch**, `task/TASK-115-launch-flip`, que só entra em `main` como último passo da liberação (Plano 5, passo 5).
Branch da virada: `task/TASK-115-launch-flip`; o SHA do commit dela está registrado em
`C:\TECH\BRAIN\tasks\TASK-115\results\plan4-implementer.md` (não é escrito aqui: não dá para saber antes do commit e mudaria esta branch).

## Decisão do dono de 2026-12-09: nenhum plano tem período de teste

"Hoje nenhum plano terá período de teste, tire isso e se houver alguma propaganda disso nos sites, tire também." Foi retirado
deste repo tudo o que oferecia, prometia ou explicava um período de teste (os pedidos antigos R2, R8, R10 e R15 abaixo ficam
**superados**, porque os avisos que eles moldavam não existem mais):

- **Saíram:** o aviso "Sem cobrança agora…" (`CheckoutTrialNotice`) no cartão de plano e no resumo do cadastro; a etapa do cadastro que
  explicava o período de teste (`TestWindowExplainerStep`, passo `test_window`); a linha "Sem período de teste…" de `/app/planos`
  (`NO_TRIAL_NOTE`/`noTrialNote`); a rota `/app/reativar` (reiniciar o teste) e o link "Consultar o período de teste de ativação" em
  `/app/billing`; e as chamadas do cliente que só serviam a isso (`getCheckoutTrialDays`, `getTestWindow`, `restartTestWindow`).
  Também saiu o conceito de "público" do cartão (`checkoutAudience`/`showsTrialNotice`); a leitura de plano no cartão agora só pergunta
  `isClinicBuyer` (sessão de clínica que não é admin).
- **Fluxo do cadastro agora:** secretarIA Mensal/Anual vão de `contact` a `addons` e ao `summary`; o combo e o PreCheck vão de `contact`
  direto ao `summary` (ver também a decisão sobre o WhatsApp, logo abaixo). A barra de progresso (`stepProgress` e `PROGRESS_LABEL`,
  em `lib/steps.ts`) tem 4 posições (`plan`, `contact`, `addons`, `summary`) e enche ao chegar no resumo. O resumo de uma seleção com
  secretarIA continua mostrando "+ R$ 5 por consulta marcada pela secretarIA" (R11).
- **Ficou, só para exibir (e bloquear com segurança) assinaturas que já estejam em `trialing`:** o rótulo "Período de teste" do selo de
  status (`lib/billing-copy.ts`), a mensagem "Disponível quando o período de teste terminar." e `LIVE_SUBSCRIPTION_STATUSES`
  (`lib/add-product.ts`), a cor do status na lista de clínicas do admin e os tipos de status/entitlement em `lib/manage-api.ts`.
  "Gratuito" (o plano grátis) e a frase "é gratuito" do guia de criação de Página do Facebook não tratam de período de teste e ficaram.
- **Guarda de fonte:** `app/__tests__/no-test-period.test.ts` falha se esses arquivos voltarem ou se qualquer texto de `app/`,
  `components/` ou `lib/` voltar a oferecer o teste (as únicas menções permitidas de "período de teste" são as duas de exibição acima).
- **Quem decide é o servidor, pelo valor de ambiente `STRIPE_TRIAL_PERIOD_DAYS`** (padrão no código: 0; o dono ajusta à mão em produção,
  e nós nunca lemos esse valor). **Ele precisa estar em 0 ou ausente**, senão os compradores continuariam ganhando um teste em silêncio,
  agora sem nenhum aviso na tela. O front continua lendo `GET /public/checkout-config` só para a disponibilidade dos add-ons; o campo
  `trial_period_days` da resposta é ignorado (nada o exige nem o usa; o servidor segue mandando, contrato intocado), então a etapa de
  add-ons não some em silêncio se o servidor deixar de enviá-lo.
- **brain-api/secretarIA:** o e-mail e os endpoints de "reiniciar o teste" ficam sem efeito com o valor em 0 (não foram tocados aqui).
  Links de e-mails já enviados para `/app/reativar` passam a cair na página inicial (o servidor web devolve a página inicial para rota desconhecida); só pode acontecer para quem já estava em teste.
- **O que o dono precisa saber:** sem janela de teste, quem compra a secretarIA é **cobrado na hora**.

## Decisão do dono de 2026-12-09 (2): o WhatsApp da secretarIA não funciona

"WhatsApp da secretarIA está desfuncional, portanto retire qualquer comentário sobre essa funcionalidade, apenas se tiver que WhatsApp
em breve apenas. Apenas existirá clínicas teste que a partir de brain-frontend/admin/tenants tem como criar." Nenhum texto dos sites
oferece, explica ou pergunta sobre o WhatsApp da secretarIA; a única fórmula que sobrou é **"WhatsApp em breve"**.

- **Saíram:** as cinco telas do cadastro que só serviam à conexão do WhatsApp (`WhatsappUsageStep`, `DedicatedNumberGuide`, `PriorApiStep`,
  `FacebookPageStep`, `PageCreationGuide`, mais o `RadioPillGroup` que só elas usavam); no resumo, as três linhas dessas respostas e o
  envio delas (`attachSignupIntake`, `POST /doctor/onboarding/intake`, que o servidor continua aceitando, só não é mais chamado); em
  "Criar minha clínica" (`/criar-clinica`), os três campos (uso do WhatsApp Business, API anterior, Página do Facebook) e o `intake`
  enviado; em `lib/manage-api.ts`, os tipos `SignupIntake*` e todo o bloco do cliente da ativação do WhatsApp (`getDoctorOnboarding`,
  `postOnboardingAttempt`, `resolveOnboardingBlocker`, `pauseOnboarding` e seus tipos), que nenhuma tela deste repo usava.
- **Mudaram:** `nextStepId(current, plan)` (sem o parâmetro `answers`; `StepId` agora é `plan | contact | addons | summary`);
  `catalogRequiresWhatsappCoexistence` virou `catalogIncludesSecretaria` (mesma regra, nome sem WhatsApp); no admin
  (`/admin/tenants`), as descrições dos produtos não dizem mais "via WhatsApp" (PreCheck: "Anamnese pré-consulta com o paciente."; secretarIA:
  "Secretária de IA / agenda, pelo chat da clínica."); no FAQ da home, a resposta de "Funciona pelo WhatsApp?" é "…WhatsApp em breve." e a
  de "A secretarIA já está disponível?" termina em "WhatsApp em breve."
- **Ficou de propósito:** "WhatsApp em breve" (selo e chip da home, demo da secretarIA, FAQ) e o rótulo **"WhatsApp para contato"** do telefone
  do comprador (cadastro, resumo e `/criar-clinica`): é o número para a equipe falar com quem compra, não o canal do produto (a mesma linha
  do rótulo já estava fixada pelo teste `assinar-routes.test.ts`). O nome do campo na API continua `whatsapp_phone`.
- **Só existirão clínicas de teste da secretarIA, criadas em `/admin/tenants`.** O portão de lançamento (`PRODUCT_LAUNCHED = false`) fica como
  está. Enquanto só houver clínicas de teste não há por que a branch `task/TASK-115-launch-flip` (a virada para `true`) entrar em `main`:
  é decisão do dono quando isso mudar (Plano 5, passo 5). Se a secretarIA voltar a ser vendida, o cadastro dela já não tem pergunta
  alguma sobre WhatsApp.
- **Guarda de fonte:** `app/__tests__/no-whatsapp-promo.test.ts` falha se as telas voltarem, se qualquer texto de `app/`, `components/` ou `lib/`
  citar "WhatsApp" fora das quatro linhas permitidas (as de "em breve", "WhatsApp para contato", o rótulo do selo da home e a pergunta
  do FAQ), se aparecer "Facebook", "Meta Business", "Coexistence", "número dedicado" ou o endpoint do `intake`, ou se o assistente
  do cadastro voltar a guardar estado de WhatsApp.
- **Fora deste repo (não alterado):** as telas internas do `secretarIA-frontend` e do `Brain-Message-Frontend` que ainda falam em WhatsApp
  (ativação do número, limites de caracteres, confirmações), e os textos legais. A landing do `secretarIA-frontend` já só diz "WhatsApp em breve".

## O que entrou aqui (âncoras por nome, não por linha)

1. **Planos e preços exibidos.** `PRICING.secretaria` (secretarIA Mensal, R$ 149,99/mês), `PRICING.secretariaAnual` (R$ 1.498,89/ano) e
   `PRICING.combo` (PreCheck + secretarIA, R$ 339,99/mês, com a cota do PreCheck Basic) em `app/(site)/_lib/pricing.ts`, com
   `SECRETARIA_USAGE_NOTE` ("+ R$ 5 por consulta marcada pela secretarIA") e `ANNUAL_DISCOUNT_NOTE` ("mais de R$ 300 de desconto").
   Valores só de exibição: o cliente nunca calcula nem envia preço. `PURCHASABLE_PLANS` e `PLAN_FAMILIES` em `app/(site)/cadastro/lib/plans.ts`,
   `PLAN_LABELS` em `lib/billing-copy.ts` e `CatalogPlanId` (`secretaria_anual`) em `lib/manage-api.ts` acompanham. Seção de preços da
   landing: `components/landing/Pricing.tsx` (três cartões da secretarIA; com o portão fechado só o cartão PreCheck compra).
2. **Lista de ofertas permitidas e roteamento.** `lib/offer-routing.ts` é o único lugar que decide quais valores de plano, catálogo e
   `precheck_template_slug` podem viajar numa URL do funil: `OFFER_PLAN_IDS`, `parseOffer` (membership em lista fixa, regex no slug, limite de
   4 ids com o plano sempre em `catalogIds[0]`, `?plan=constructor` não resolve), `assinarPath`, `plansPagePath`, `accountGateRoutes`
   (`existingAccount` → `/login?next=…`, `newAccount` → `/cadastro` ou `/secretaria/cadastro` com `novo=1`), `cadastroGateRedirect` e
   `plansDestination` (só aceita o que passa por `safeNextPath` e tem caminho exatamente `/app/planos`; devolve a URL **reconstruída**, nunca o
   texto recebido). `resolvePlan` (`cadastro/lib/plans.ts`) e `anonymousCheckoutRoute` (`lib/checkout-cta.ts`) passaram a delegar a `parseOffer`.
3. **Pergunta "Você já tem conta na Brain?".** Rota estática nova `/assinar` (`app/(site)/assinar/page.tsx`, decisão pura em
   `assinarView` de `view.ts`, precedência `planos` > `invalid` > `waitlist` > `question`; `probeSignedIn` (`lib/plans-page.ts`) trata conta
   pessoal viva como logada, ver R4, e pergunta a conta pessoal **antes** do cookie de clínica, ver R16). `/cadastro` sem `novo=1` (e `/secretaria/cadastro`, que o reexporta) redireciona para `/assinar` mantendo os parâmetros
   permitidos (`cadastroGateRedirect`); o link antigo do PreCheck (`/cadastro?plan=precheck_basic&precheck_template_slug=cardiologia`) chega ao
   wizard com o slug intacto. Cartões de apoio extraídos para `app/(site)/_components/FunnelCards.tsx` e `BrandHeader.tsx`.
4. **Login que serve qualquer tipo de conta no caminho dos planos.** `app/(SignOut)/login/page.tsx`: com `next` aceito por `plansDestination`,
   entra primeiro pelo login de conta (`loginPersonalAccount`, que atende conta com mais de uma clínica) e só cai no login legado quando
   `shouldUseLegacyLogin` (`lib/plans-access.ts`: 503 `staff_account_not_enabled` ou 409 `requires_password_change`) diz que a conta não
   serve; mostra o link "Não consigo entrar". Novo `listPersonalMemberships` em `lib/manage-api.ts` (`GET /auth/account/memberships`).
5. **Página logada `/app/planos`.** `lib/plans-page.ts`: `plansBoot` decide **qual clínica compra** (admin, pronta, login, sem clínica, uma
   clínica = selecionar, várias = **perguntar, nunca escolher sozinho**) e `readPlansBoot` define a ordem (sessão de clínica em memória, depois
   conta pessoal, depois o cookie de renovação); `offerAction` decide o que cada cartão pode fazer (gated, atual, checkout, add-product,
   bloqueado, falar com a equipe). Página e cartões em `app/(site)/app/planos/{page.tsx,offers.ts,planos.css}`. Em `lib/add-product.ts`:
   `LIVE_SUBSCRIPTION_STATUSES`, `isPlanSwitchOnly`, `SWITCH_PLAN_MESSAGE` e a regra nova de `decideCta` (assinatura viva nunca vai para um
   segundo checkout; anual e combo só pela equipe; clínica com plano anual vivo, em qualquer status vivo, não recebe add-product).
   `checkoutErrorMessage` (`lib/checkout-cta.ts`) trata 403 `billing_role_required`. (A linha "Sem período de teste…" e o conceito de
   público do cartão, que existiam aqui, saíram em 2026-12-09, ver a decisão do dono acima.)
6. **Cadastro genérico da Brain.** `ContactStep` sem texto de privacidade e com rótulos genéricos; `nextStepId` saiu de `CadastroWizard.tsx` para
   `app/(site)/cadastro/lib/steps.ts` (secretarIA Mensal/Anual passam por `addons` e vão ao resumo, o combo vai direto ao resumo);
   `PlanStep` e `SummaryStep` com texto de ciclo "de cobrança" e a linha "+ R$ 5" (R3, R11).
7. **Privacidade só depois de assinar.** `app/(site)/cadastro/lib/consent.ts`: `PRIVACY_VERSION` (`"2026-12-07"`), `privacyPolicyHref` (monta o link da
   política só a partir do endereço configurado do Portal, `/privacidade/`) e `acceptThenEnter` (espera no máximo 5 s a gravação e **entra de
   qualquer jeito**, R9). Em `app/(site)/checkout/sucesso/page.tsx` a visão `ready-privacy` mostra o link (`rel="noopener noreferrer"`) e o botão
   "Aceitar e entrar", que chama `acceptPrivacyPolicy` (`lib/manage-api.ts`) e depois `enterPortal`. Vale para o cadastro frio e para o cupom de
   cortesia; a volta do console não passa por aí.
8. **Admin "Cadastros".** `lib/inbound-leads.ts` (`inboundLeadsQuery`, `STAGE_LABEL`, `CONTACT_LABEL`, `contactActions`),
   `app/(site)/admin/inbound/_components/InboundLeadsView.tsx` e duas abas em `app/(site)/admin/inbound/page.tsx` (`Demonstrações` continua o
   padrão; `Cadastros` é novo). Chamadas `adminListInboundLeads`, `adminPatchInboundLead` e `adminDeleteInboundLead` em `lib/manage-api.ts`;
   nomes legíveis dos add-ons em `lib/signup-addon-labels.ts`. Excluir pede confirmação; nenhuma linha de lead vai para `console.*`.

Testes novos ou ampliados (vitest em node, sem jsdom): `lib/__tests__/offer-routing.test.ts`, `plans-page.test.ts`, `plans-access.test.ts`,
`inbound-leads.test.ts`, `inbound-leads-view.test.ts`, `add-product.test.ts`, `checkout-cta.test.ts`, `plan-checkout-cta.test.ts`,
`manage-api.test.ts`; `app/__tests__/assinar-routes.test.ts` (guarda de fonte do funil), `no-test-period.test.ts` (guarda de fonte: nada oferece
período de teste), `checkout-sucesso.test.ts`, `pricing-section.test.ts`, `launch-gate.test.ts`; `app/(site)/assinar/__tests__/view.test.ts`; `app/(site)/cadastro/lib/__tests__/{steps,consent,plans,plan-step,summary-step}.test.ts`.

## Contratos do servidor de que depende

Este repo só consome; nada aqui define preço ou etapa de lead.

**brain-api, Plano 1 (leads e privacidade, migração `0045_*`):**
- `POST /billing/privacy-acceptance` com `{"version": "2026-12-07"}`, sessão de clínica, resposta 204. O tenant vem da sessão, não do corpo.
- `GET /admin/inbound-leads?stage=&abandoned=&skip=&limit=` (forma `Page`), `PATCH /admin/inbound-leads/{id}` com `{"contact_status": …}` e
  `DELETE /admin/inbound-leads/{id}` (204). Só papel admin. **A resposta do PATCH precisa trazer `abandoned`** (o tipo `AdminInboundLead` do front
  exige); confirmar quando as rotas existirem.
- O lead é gravado pelo servidor dentro do cadastro verificado; `POST /public/signup-intents` não mudou, então o front não envia nada novo no cadastro.

**brain-api, Plano 2 (cobrança):**
- Ids de catálogo `secretaria_anual` (novo) e `secretaria_basico`/`complete_clinic_combo` reprecificados; o front só envia ids de uma lista permitida.
- O plano anual cria a assinatura no servidor, em modo de cobrança flexível (intervalos mistos: anual fixo + consulta marcada mensal), depois de um
  Checkout de salvar cartão; o front chama o **mesmo** endpoint de checkout. O Checkout de assinatura do logado não aplica período de teste; desde a decisão de 2026-12-09 nenhum checkout aplica, desde que
  `STRIPE_TRIAL_PERIOD_DAYS` esteja em 0 ou ausente no servidor.
- Add-product da secretarIA em assinatura viva do PreCheck anexa o preço mensal e o de consulta marcada e cobra o proporcional na hora (a tela diz isso
  antes de confirmar: `describeCharge`, R1).

**Já existentes em `main` do brain-api, agora consumidos:** `GET /auth/account/memberships`, `POST /auth/account/login`, login legado `POST /auth/token`
(com os dois códigos de `shouldUseLegacyLogin`), `GET /entitlements`, `POST /billing/portal`, `POST /billing/checkout`.

**secretarIA, Plano 3:** nenhum contrato chamado por este repo. Só a frase "+ R$ 5 por consulta marcada" depende de a cobrança por consulta existir.

## Ordem de liberação (decisão do dono, não executar)

Migrações do brain-api (`0045`, depois `0046`+) → brain-api (Planos 1 e 2) → secretarIA (API **e** worker) → **este repo** → variáveis/flags → por
último a virada do portão (`task/TASK-115-launch-flip`), só depois de existirem os preços reais no Stripe e de uma compra de sandbox provada
(inclusive secretarIA Anual com o add-on de analytics, ver pendências). Com o portão fechado, este repo contra um brain-api antigo degrada sem
quebrar: o funil do PreCheck funciona, "Aceitar e entrar" entra mesmo se a gravação falhar (R9) e a aba Cadastros mostra erro até as rotas existirem.
O nginx já serve as duas rotas novas (`try_files $uri $uri.html $uri/`); nenhum ajuste de Dockerfile ou nginx.

## Decisões tomadas na construção (R1 a R17)

| # | Decisão | Custo se estiver errada |
|---|---|---|
| R1 | `describeCharge` (`lib/add-product.ts`): a linha da secretarIA passa a dizer R$ 5 por consulta marcada, na mesma fatura (a antiga falava de cobrança por paciente/profissional/lembrete); teste atualizado | uma linha de texto |
| R2 | ~~`PlanCheckoutCta` não mostra `CheckoutTrialNotice` quando uma sessão de clínica compra para a própria clínica~~ **SUPERADO 2026-12-09:** o aviso saiu para todos | — |
| R3 | `PlanStep.tsx` (escolha mensal/anual no cadastro) ganha texto correto da secretarIA, a linha "+ R$ 5" e a nota do desconto anual | edição de texto |
| R4 | `/assinar` trata conta pessoal viva (`ensurePersonalAccount`) como logada e manda para `/app/planos`: quem tem várias clínicas e nenhuma escolhida também já está logado | uma requisição a mais; duas linhas a remover |
| R5 | Ordem de `readPlansBoot`: sessão de clínica em memória, depois conta pessoal (pergunta qual clínica), depois o cookie de renovação; sessão sem clínica e sem conta pessoal vira `no-clinic`, não `/login` | reordenar poucas linhas |
| R6 | Clínica com plano **anual** vivo recebe "fale com a equipe" para qualquer add-product (misturar intervalos fica fora, SPEC 2) | uma clínica anual precisa falar com a equipe para somar o PreCheck |
| R7 | Falha ao consultar a conta pessoal em `readPlansBoot` não é engolida (conflitaria com "nunca cair numa clínica em silêncio") | uma tela de tentar de novo num soluço de rede |
| R8 | ~~`CheckoutTrialNotice` diz "o ciclo de cobrança começa", não "o ciclo mensal"~~ **SUPERADO 2026-12-09:** o aviso não existe mais | — |
| R9 | `acceptThenEnter` espera no máximo 5 s e entra de qualquer jeito (SPEC 6.3: "uma falha nunca deixa o cliente que pagou de fora" vale também para chamada pendurada) | uma aceitação não gravada numa rede muito lenta |
| R10 | ~~O explicador do período de teste também diz "ciclo de cobrança"~~ **SUPERADO 2026-12-09:** a etapa do explicador saiu do cadastro | — |
| R11 | O resumo do cadastro mostra "+ R$ 5 por consulta marcada" para qualquer seleção com secretarIA (o comprador do combo não via isso dentro do cadastro) | remover uma linha |
| R12 | Ações do lead dizem "Marcar como convertido" (não "Converter em tenant", que sugeriria que uma clínica é criada) | um rótulo |
| R13 | Id de add-on no cartão do lead mostra o nome do add-on, não "Plano contratado" | um rótulo |
| R14 | Excluir lead diz a verdade (SPEC 10.6): sai só a linha do lead; conta e clínica da pessoa continuam e são apagadas à parte. O botão continua "Excluir (LGPD)" | uma frase |
| R15 | ~~`/app/planos` mostra uma linha honesta nos cartões compráveis com secretarIA: sem período de teste~~ **SUPERADO 2026-12-09:** sem teste em lugar nenhum, não há o que contrastar; a linha saiu | — |
| R16 | `/assinar` pergunta a conta pessoal **antes** do cookie de clínica, então um cookie antigo nunca escolhe a clínica em silêncio em `/app/planos`; teste do caminho combinado. Sem controle "Trocar de clínica" agora (tela nova, fora do plano) | quem tem várias clínicas poderia comprar para a clínica mostrada ("Clínica: X") sem poder trocar naquela página |
| R17 | Etapa `subscribed` do lead diz "Assinou" (assinatura por cupom de cortesia também conta; "(teste grátis)" podia ser falso) | um rótulo |

## Pendências menores adiadas (nenhuma bloqueia)

- **`/assinar`:** uma sonda que nunca responde não tem tempo limite; comentários de `LaunchWaitlistForm`/`LaunchWaitlistModal` ainda dizem que o anônimo vai
  para `/cadastro` (fora do escopo).
- **Login:** o caminho `requires_password_change` envia a senha duas vezes e deixa sessão sem clínica (igual ao caminho existente de role-home; a página de planos
  pode devolver para o login); falta teste de comportamento do ramo; admin no caminho dos planos vê "E-mail ou senha incorretos"; "Esqueci a senha" perde o destino
  dos planos.
- **`/app/planos`:** `?intencao=nova-clinica` digitado à mão leva "Contratar" para `/criar-clinica`; os add-ons da oferta não vão para o checkout do logado;
  401 em `listPersonalMemberships` mostra "verifique a conexão" sem saída.
  **Pré-existente:** o refresh de 401 em `manageFetch` adota a clínica do cookie sem checar `tenantId` (uma ação de cobrança pode rodar para outra clínica que a
  mostrada, após trocar de clínica em outra aba): candidato a tarefa própria.
- **Cadastros e vitrine:** `plans.ts` tem cast e guarda `!meta` mortos, `ResolvedPlan.planId` poderia ser `OfferPlanId`, a regex do slug está duplicada em
  `cadastro/page.tsx`; cartão "Disponível" só no mensal, teste do portão aceita um único "Falar com a equipe", ramo `mk-plan__price--text` parece morto.
- **Pós-pagamento (`/checkout/sucesso`):** sessão morta com Portal sem endereço utilizável pode cair em `/login` em vez de `/app/billing`; duplo clique rápido pode enviar a
  aceitação duas vezes (falta guarda por ref); aceitação mais lenta que 5 s é abortada pela navegação (`keepalive: true` ajudaria); `checkout-sucesso.test.ts`
  simula hooks por posição (frágil).
- **Admin:** `lib/inbound-leads.ts` mistura rótulos, query e reducer; `formatDate` quase duplicado; sem botão de tentar de
  novo se a primeira carga falhar; sem guarda de desmontagem (inofensivo no React 19); testes da view simulam `useCallback`/`useEffect`; abas aninhadas sem painéis.

## Próximas tarefas (follow-ups, não feitos aqui)

- Controle "Trocar de clínica" em `/app/planos` para quem tem várias clínicas (hoje a página mostra "Clínica: X" sem troca; ver R16).
- `keepalive: true` na chamada de aceitação de privacidade, para ela não ser abortada pela navegação depois de 5 s.
- O refresh de 401 em `manageFetch` adota a clínica que o cookie tiver, sem checar `tenantId` (pré-existente; tarefa própria).

## Itens em aberto para o dono

1. **`STAFF_ACCOUNT_CREDENTIALS_ENABLED` precisa estar ligado em produção** (flag do brain-api; no código o padrão é ligado, mas não dá para conferir o ambiente daqui). Sem
   isso quem tem várias clínicas não consegue entrar para comprar.
2. ~~**Texto do teste grátis.**~~ **FECHADO 2026-12-09:** nenhum plano tem período de teste e nada o anuncia mais. **Ação do dono:** conferir que
   `STRIPE_TRIAL_PERIOD_DAYS` está em 0 ou ausente em produção (nunca lemos esse valor daqui), e que a página do Stripe não mostra texto de teste.
3. **A confirmação de privacidade é pedida só na tela de pagamento concluído** (decisão do dono). Quem fechar a aba ali fica sem aceite gravado.
4. **Plano anual com o add-on de analytics** precisa ser provado no sandbox do Stripe: a compra de teste deve incluir secretarIA Anual **com** o add-on. No cliente funciona; o
   Plano 2 cria essa assinatura em modo flexível (intervalos mistos) e depende de ser liberado antes deste repo.
5. **A tela admin Cadastros não está provada em navegador** até as rotas `/admin/inbound-leads` existirem no brain-api (no momento desta escrita o worktree do brain-api tinha o registro do
   lead, a aceitação de privacidade e o webhook, mas ainda não essas rotas).
6. ~~**(h) Cliente que já tem conta e compra a secretarIA em `/app/planos` também deveria ganhar a janela de teste do WhatsApp?**~~ **FECHADO 2026-12-09:**
   ninguém ganha janela de teste. Consequência a conhecer: quem compra a secretarIA é cobrado na hora.
7. **(i) O add-on de analytics tem dois nomes no código:** "Dashboard Avançado" (cadastro e admin) e "Relatórios detalhados da clínica" (`/app/billing`). Escolher um.
8. **(j) Excluir um lead remove só a linha do lead,** não os dados da conta da pessoa (SPEC 10.6). Apagar a conta/clínica por LGPD é um passo à parte (R14).

## Validação (2026-12-07, a partir de `C:\TECH\...`)

- `npm test`: **39 arquivos / 552 testes**, todos passando, depois da rodada de correções da revisão final (R14 a R17); a base em `main` `2c004f4` era 24 arquivos / 349 testes.
- `.\node_modules\.bin\tsc.cmd --noEmit`: exit 0.
- `npm run build` (sem `NEXT_PUBLIC_*`): "Compiled successfully", 33 páginas estáticas; `out\assinar\index.html` e `out\app\planos\index.html` existem; a string
  `Program Files` aparece em **0** dos 111 arquivos de `out\_next\static` (e em nenhum HTML/TXT de `out`).
- `npm run lint` não é rodado (ESLint não instalado; trava em prompt interativo).

Depois da retirada do período de teste (2026-12-09), também a partir de `C:\TECH\...`:

- `npm test`: **40 arquivos / 550 testes**, todos passando (545 logo após a retirada; +5 depois do ajuste da revisão, que passou a ignorar o campo
  antigo `trial_period_days` e ampliou o teste-guarda). Saíram os testes do aviso, do explicador, da linha de `/app/planos` e das chamadas do
  teste; entrou `no-test-period.test.ts`, mais os testes de `isClinicBuyer` e da barra de progresso.
- `.\node_modules\.bin\tsc.cmd --noEmit`: exit 0. `npm run build` (sem `NEXT_PUBLIC_*`): "Compiled successfully", **32** páginas estáticas
  (a rota `/app/reativar` não existe mais em `out\`).
- Busca em `out\` (HTML, TXT e JS; o JS guarda acentos como `\xNN`, então as duas formas foram buscadas): "Sem cobrança agora", "teste de ativação",
  "teste de conexão", "WhatsApp Coexistence", "reativar", "Reiniciar" e "test-window" aparecem **0** vezes. "período de teste" aparece **4** vezes, todas de
  exibição de assinatura já em `trialing`: o rótulo "Período de teste" do selo de status (2, módulo `billing-copy` empacotado em dois blocos) e a mensagem
  "Disponível quando o período de teste terminar." (2, módulo `add-product` empacotado em dois blocos).

Depois da retirada do WhatsApp da secretarIA (2026-12-09, decisão 2), também a partir de `C:\TECH\...`:

- `npm test`: **41 arquivos / 560 testes**, todos passando (entrou `no-whatsapp-promo.test.ts`; `steps.test.ts` foi reescrito para os 4 passos; saiu o teste
  de `attachSignupIntake`). `.\node_modules\.bin\tsc.cmd --noEmit`: exit 0. `npm run build` (sem `NEXT_PUBLIC_*`): exit 0, **32** páginas estáticas.
- Busca em `out\`: "Facebook", "Coexistence", "Meta Business" e "número dedicado" aparecem **0** vezes nos textos (a única ocorrência de "facebook" é a lista de
  robôs de pré-visualização do próprio Next.js). "WhatsApp" aparece só em: "WhatsApp em breve" (chip da demo e FAQ, na home), o rótulo do selo da home
  (ao lado da etiqueta "em breve"), a pergunta do FAQ "Funciona pelo WhatsApp?" (resposta termina em "WhatsApp em breve.") e "WhatsApp para contato"
  (cadastro, resumo e `/criar-clinica`).

## Pendências / não provado

- **Nada disto foi visto em navegador ainda.** A prova até aqui é teste (guardas de fonte, renderização em servidor, funções puras), `tsc` e o build estático. A verificação
  em navegador local (landing, `/assinar`, wizard, `/app/planos` com uma e com várias clínicas, redirecionamentos abertos recusados, `return_to` do console, aba Cadastros) é a Task 11
  do plano, depois da revisão de segurança independente.
- Compra real, preços reais do Stripe e entrega da cobrança por consulta marcada não foram tocados: pertencem aos Planos 2, 3 e 5.

## 409 `subscription_shape_unsupported` (2026-12-10, branch `task/TASK-115-avisos`)

A brain-api recusa mudar o PreCheck de uma assinatura com item anual (ou com agendamento / cliente
divergente). `addProductErrorMessage` e `precheckUpgradeErrorMessage` (`lib/add-product.ts`) mostram
"A sua assinatura só pode ser alterada pela nossa equipe. Fale com a Brain." no diálogo de adicionar e no
upgrade de `/app/billing`. Visto no navegador contra uma API simulada (não contra a brain-api real).
LOCAL, sem push/deploy.

## Primeira cobrança não concluída (plano anual)

Quando o banco recusa o cartão ou pede confirmação, `/app/billing` mostra o aviso "O pagamento ainda não
foi concluído" com o prazo e o botão para a página da Stripe (`PendingPaymentNotice`,
`lib/pending-payment.ts`, `getPendingPayment`). O aviso vem de `GET /billing/pending-payment` e some em
qualquer falha. Vindo do checkout (`?checkout=success`, que `/app` agora preserva) a tela pergunta até
10 vezes, porque o evento da Stripe pode atrasar. Nova compra nesse intervalo recebe `409 payment_pending`,
com mensagem própria. **Exige o brain-api com essa rota**; sem ela o aviso simplesmente não aparece.

Visto no navegador com uma API simulada local (computador e celular); não visto contra a Stripe real.
