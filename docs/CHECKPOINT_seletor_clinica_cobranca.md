# Checkpoint — trocar de clínica em "Cobrança" (TASK-116)

Estado: LOCAL na branch `task/TASK-116-seletor-clinica` (parte de `task/TASK-115-frontend-funnel`,
que precisa ser mesclada antes). Sem push, sem deploy, sem mudança no brain-api.

## O que faz
- `/app/billing`: conta com duas ou mais clínicas ativas vê o seletor "Ver a cobrança de qual
  clínica?". Escolher uma e tocar em "Ver" RECARREGA a página em `?vinculo=<id>`; a casca da conta abre aquela
  clínica (`ensurePortalClinic` → `POST /auth/account/select`) e tudo (plano, situação, extras,
  limites, PreCheck, "Gerenciar assinatura") usa o token dela. Nada da anterior sobrevive.
- Quem não é gestor da clínica escolhida vê só o nome dela e um aviso (`canSeeBilling`;
  sem `can_manage_billing` na resposta, vale o papel da própria sessão).
- Uma clínica só, ou sessão antiga (não veio da conta pessoal): tela igual a antes
  (`readBillingClinics` devolve vazio; a sessão antiga nem consulta a lista).
- Login: o login comum recusa conta com várias clínicas ("E-mail ou senha incorretos", regra do
  brain-api). Novo link "Entre por aqui" (`/login?conta=pessoal`) usa a conta pessoal e abre a
  primeira clínica ativa; o seletor troca.

Regras em `lib/billing-clinics.ts`; testes em `lib/__tests__/billing-clinics.test.ts`.

## No servidor (brain-api)
- Trocar de clínica: `select_membership` exige vínculo próprio e ativo.
- Pagar, abrir portal, comprar avulsas, mudar de plano: `require_billing_manager` (403).
- LEITURA continua aberta a qualquer membro: `GET /entitlements` (outros consumidores precisam
  dele) e `GET /billing/precheck/usage` (inclui o valor gasto com avulsas). Para quem não é
  gestor, quem esconde é a tela. Fechar a segunda rota é decisão pendente.

## Verificação
572 testes, `tsc --noEmit` e `npm run build` passando; navegador contra servidor de dados falsos
(3 clínicas: gestor ativo, gestor com pagamento pendente, médico não gestor; uma clínica só;
login pelo link; celular no escuro). Não visto com o brain-api real.

## Pendente
- Ao voltar do portal da Stripe (endereço fixo, sem `vinculo`), quem entrou pela conta pessoal
  pode cair no login e precisa usar o link novo (já era assim antes).
- `graphify update` não rodado nesta branch (evitar conflito com a TASK-115).
