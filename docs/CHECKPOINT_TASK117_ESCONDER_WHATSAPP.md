# TASK-117 — WhatsApp da secretarIA escondido (nada apagado)

Estado: **local e commitado** na branch `task/TASK-117-esconder-whatsapp`; sem push e sem deploy.

- Base: `2c004f4` (`main`). Tag local `whatsapp-antes-de-esconder` aponta para ela.
- Motivo (dono, 2026-12-09): o WhatsApp da secretarIA não funciona hoje; publicidade só pode
  dizer "WhatsApp em breve".

## Interruptor

`lib/whatsapp-flag.ts` → `WHATSAPP_ENABLED = false`. Constante de código, sem variável de
ambiente. Com `true`, telas e textos voltam a ser os de `2c004f4` (coberto por
`app/__tests__/whatsapp-enabled.test.ts` e `cadastro/lib/__tests__/steps.test.ts`). Religar:
trocar para `true`, rebuild e deploy; o teste "ships with the flag off" e o
`whatsapp-hidden.test.ts` passam então a falhar de propósito e devem ser ajustados juntos.
Guia geral: `tasks/TASK-117/WHATSAPP_RELIGAR.md` (workspace BRAIN).

## O que fica escondido com o interruptor desligado

| Arquivo | Função / componente | Efeito |
|---|---|---|
| `app/(site)/cadastro/lib/steps.ts` (novo; saiu do wizard) | `nextStepId`, `stepAfterAddons`, `stepProgress` | O wizard pula `usage`, `dedicated_number`, `prior_api`, `fb_page`, `page_creation` e `test_window`: plano → contato → complementos (secretarIA) → resumo |
| `.../_components/ContactStep.tsx` | `ContactStep` | "WhatsApp da clínica" vira "Telefone para contato" (mesmo campo `whatsapp_phone`) |
| `.../_components/SummaryStep.tsx` | `SummaryStep` (`hasIntake`) | Sem linhas de uso/API/Facebook; não chama `attachSignupIntake`; rótulo do telefone |
| `.../lib/plans.ts` | `PURCHASABLE_PLANS` | Frases dos planos sem "no WhatsApp" (vale também para PreCheck, que é só Portal) |
| `app/(SignOut)/criar-clinica/page.tsx` | `CreateClinic` | Sem as 3 perguntas; `intake` não é enviado (opcional no brain-api); rótulo do telefone |
| `app/(site)/_components/CheckoutTrialNotice.tsx` | `CheckoutTrialNotice` | Aviso do período de teste de conexão não aparece |
| `app/(site)/app/reativar/page.tsx` | `ReativarPage` / `BackToBilling` | Redireciona para `/app/billing`; não lê nem reinicia o período de teste (`RestartButton` fica) |
| `app/(site)/app/billing/page.tsx` | `BillingPage` | Sem o link "Consultar o período de teste de ativação" |
| `app/(site)/page.tsx` | `FAQ` | As duas respostas dizem "WhatsApp em breve" |
| `app/(site)/admin/tenants/page.tsx` | `TenantDetail` (`ProductToggle`) | Descrições sem "via WhatsApp" |

Telas do wizard que só ficam sem caminho de acesso: `WhatsappUsageStep`,
`DedicatedNumberGuide`, `PriorApiStep`, `FacebookPageStep`, `PageCreationGuide`,
`TestWindowExplainerStep`.

## O que continua visível de propósito

- Home: linha de status "WhatsApp · Em breve", a pergunta "Funciona pelo WhatsApp?" e o selo
  "WhatsApp em breve" da demonstração (`SecretariaDemo`).
- Telefone de contato do comprador (obrigatório no payload, como antes).
- Código sem tela hoje, intocado: `Phone.tsx` (mockup sem import) e os clientes de onboarding /
  test window em `lib/manage-api.ts`.

## Guarda contra regressão

`app/__tests__/whatsapp-hidden.test.ts` renderiza as telas com o interruptor desligado e
mantém a lista dos arquivos que podem citar "WhatsApp" em texto; um arquivo novo falha o teste.

## Validação

`npm test` (374), `npx tsc --noEmit` e `npm run build` passam; antes da mudança eram 349 testes,
todos passando. Não conferido em navegador nesta etapa.

## Pontos em aberto (decisão do dono)

1. Rótulo do telefone: aqui é "Telefone para contato"; a TASK-115 usa "WhatsApp para contato".
2. Se a venda da secretarIA abrir com o interruptor desligado, o backend pode ainda criar um
   período de teste no Stripe que cancela sem aprovação da Meta, agora sem aviso na tela. Hoje a
   venda está fechada (`PRODUCT_LAUNCHED = false`).
3. Sem `intake`, o brain-api inicia o onboarding em `aquecimento`; confirmar se os e-mails
   automáticos de reconexão podem atingir essas clínicas (backend, fora desta task).
4. "Plano e pagamento" pode listar o limite "Mensagens para retomar contato por mês" e o
   complemento "Contato com pacientes que não retornaram" (`lib/billing-copy.ts`); não citam
   WhatsApp e não foram alterados.

## Merge futuro com a TASK-115 (`task/TASK-115-frontend-funnel`)

A TASK-115 apaga o que aqui só foi escondido e cria o próprio `cadastro/lib/steps.ts`. Conflitos
esperados: `cadastro/lib/steps.ts` e seu teste, `CadastroWizard`, `SummaryStep`, `ContactStep`,
`criar-clinica`, `plans.ts`, `app/(site)/page.tsx`, `admin/tenants`, `billing/page.tsx`,
`CheckoutTrialNotice` e `reativar` (removidos lá). Os testes desta task dependem das telas que a
TASK-115 remove, e o `no-whatsapp-promo.test.ts` de lá proíbe os textos que aqui ficam atrás do
interruptor: decidir no merge entre esconder (este) e apagar (aquele).
