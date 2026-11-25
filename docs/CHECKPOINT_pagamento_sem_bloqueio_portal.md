# CHECKPOINT — pagamento sem bloqueio do Portal (parte do brain-frontend)

TASK-093, Plano 1 (Task 7 + item 4 do adendo de 2026-11-24 + parte desta repo da Task 8).
Estado: **LOCAL** — commitado na branch `task/TASK-093-pagamento-portal`, **não** enviado, **não** deployado.
Desenho completo: `tasks/TASK-093/DESIGN.md` e `plans/PLANO_1_BRAIN_E_PORTAL.md` (no repo de orquestração BRAIN).

## O que entrou aqui

1. **Rotas da secretarIA na Brain.** Três páginas só reexportam as atuais (sem código copiado):
   - `app/(site)/secretaria/cadastro/page.tsx` → `/secretaria/cadastro/` (reexporta `/cadastro`);
   - `app/(site)/secretaria/checkout/sucesso/page.tsx` → `/secretaria/checkout/sucesso/`;
   - `app/(site)/secretaria/checkout/cancelado/page.tsx` → `/secretaria/checkout/cancelado/`.
   As rotas antigas (`/cadastro`, `/checkout/sucesso`, `/checkout/cancelado`) **continuam** — e-mails e retornos do
   Stripe já emitidos apontam para elas. As URLs de retorno do Stripe vêm do brain-api e **não** foram mudadas.
   Guarda: `app/__tests__/secretaria-routes.test.ts`.
2. **`unpaid` na tela "Plano e pagamento".** O brain-api agora grava o status `unpaid` (antes `inactive`) e o reporta
   como atraso. `humanizeStatus` saiu de `app/(site)/app/billing/page.tsx` para `lib/billing-copy.ts`
   (`humanizeBillingStatus`, para ser testável); `unpaid` mostra "Pagamento pendente" com o mesmo selo de `past_due`
   (`badge--amber`). Teste: `lib/__tests__/billing-status.test.ts`. O comentário de status em `lib/manage-api.ts`
   (`Entitlements.status`) lista `unpaid`.

## Ordem de deploy (decisão do dono, não executar)

brain-api → secretarIA (API + worker) → Portal. Este repo não depende da ordem: as rotas são aditivas e `unpaid`
só aparece quando o brain-api novo o devolver (com o antigo, nada muda).

## Validação (2026-11-24)

`npm test` (24 arquivos / 342 testes, base: 22 / 325), `.\node_modules\.bin\tsc.cmd --noEmit` (0 erros),
`npm run build` (as 3 rotas novas saem em `out/secretaria/...`). `npm run lint` não é rodado (ESLint não instalado).

## Pendências / não provado

- **Não visto no navegador**: nem as rotas novas nem o selo `unpaid` (exigiria sessão real e uma assinatura em `unpaid`;
  proibido mexer no Stripe/produção). A prova é por teste de fonte + build.
- A tela de admin (`app/(site)/admin/tenants/page.tsx`, `STATUS_TONE`) não conhece `unpaid` e mostra o texto cru com
  tom neutro. Fora do escopo pedido; decidir depois se vale mapear.
- Nenhum link/CTA do site passa a usar `/secretaria/...` ainda: são aliases disponíveis. Trocar os links é decisão separada.
- Apagar cadastro/checkout órfãos do site da secretarIA continua decisão separada do dono (DESIGN, decisão 7).
