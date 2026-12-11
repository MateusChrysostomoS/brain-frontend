// pricing.ts — display-only PT-BR pricing shown on the marketing site. These
// strings are NOT the commercial source of truth — that's brain-api's catalog
// (services/catalog.py) plus the live Stripe Price behind each
// STRIPE_PRICE_MAP key — this module just keeps "R$ ..." literals and catalog
// id lists out of JSX so page.tsx never hardcodes a price string.
//
// ⚠️ Cada `amount` abaixo TEM DE BATER com o unit_amount do Price live que o
// STRIPE_PRICE_MAP aponta para aquele plano. Mostrar um valor e cobrar outro é
// a falha que o cliente descobre no extrato, não na tela. Tabela de 2026-09-03:
// precheck_start R$ 119,99 · precheck_basic R$ 209,99 · precheck_advanced
// R$ 599,99 (mensais, BRL).
// secretarIA offers (TASK-115, 2026-12-07, BRL): secretaria_basico R$ 149,99 a
// month · secretaria_anual R$ 1.498,89 a year · complete_clinic_combo R$ 339,99
// a month. Each of the three also bills R$ 5 per appointment booked by
// secretarIA, monthly.

// ── Cota mensal de pré-consultas por faixa do PreCheck ──────────────────────
//
// UM lugar só, de propósito: a cota é decisão comercial que ainda vai mudar, e a
// duplicação já custou uma divergência silenciosa de um mês. Editar os três
// números abaixo acerta a landing (/#planos) e o passo de escolha de plano do
// /cadastro juntos — nenhum outro arquivo repete o valor.
//
// ⚠️ ELES TÊM DE BATER com o que a brain-api concede de verdade:
// `PRECHECK_START_CONSULTATIONS_PER_MONTH`,
// `PRECHECK_BASIC_CONSULTATIONS_PER_MONTH` e
// `PRECHECK_ADVANCED_CONSULTATIONS_PER_MONTH`, env do serviço
// `secretaria_brain-api` no EasyPanel. Quem enforce é o backend
// (services/precheck_billing.py); isto aqui é só o que prometemos. Mexer só aqui
// promete o que não se entrega; mexer só lá entrega o que não se cobrou — mude
// os dois na mesma rodada.
//
// 2026-09-02: alinhados em 100/300, que é o que o ambiente deployado já
// concedia. A tabela comercial de 02/08 dizia 50/150 e as env vars nunca foram
// setadas para isso, então a vitrine prometeu METADE do que o backend liberava.
// 2026-09-03: entra a faixa Start (50), o degrau de entrada da tabela de três
// planos — o default de `PRECHECK_START_CONSULTATIONS_PER_MONTH` na brain-api
// já é 50, então esta faixa nasce alinhada sem env var nova.
export const PRECHECK_QUOTA = { start: 50, basic: 100, advanced: 300 } as const;

// The per-booking fee that every secretarIA-bearing offer charges on top of its
// fixed price, billed monthly. The ONE place the amount lives: the usage note, the
// "Como a cobrança funciona" block of /app/billing (lib/plan-explanation.ts) and the
// add-product confirmation (lib/add-product.ts) all read it from here.
export const SECRETARIA_APPOINTMENT_FEE = "R$ 5";
export const SECRETARIA_USAGE_NOTE = `+ ${SECRETARIA_APPOINTMENT_FEE} por consulta marcada pela secretarIA`;

// Yearly versus twelve monthly payments: 12 x 149,99 - 1.498,89 = 300,99.
export const ANNUAL_DISCOUNT_NOTE = "mais de R$ 300 de desconto";

export type PricingPlanKey =
  | "precheckStart"
  | "precheck"
  | "precheckAdvanced"
  | "secretaria"
  | "secretariaAnual"
  | "combo";

export type PricingPlan = {
  name: string;
  tagline: string;
  amount: string;
  unit: string;
  // Os bullets do card. Vivem AQUI e não no JSX de page.tsx porque a mesma lista
  // é lida pelo passo de escolha de plano do /cadastro (cadastro/lib/plans.ts).
  // Duplicar a promessa comercial em dois arquivos é exatamente como a vitrine e
  // o checkout passam a dizer coisas diferentes sobre o que o médico compra.
  features: string[];
  // Charge on top of `amount`, shown with the price.
  usageNote?: string;
  // Savings highlight for a longer billing interval.
  discountNote?: string;
  // Catalog ids sent as `catalog_ids` on the public self-service signup intent
  // (POST /public/signup-intents). `null` means self-service checkout isn't
  // wired for the plan.
  catalogIds: string[] | null;
};

export const PRICING: Record<PricingPlanKey, PricingPlan> = {
  // Entry tier (2026-09-03). Carries the "o que é o PreCheck" bullets because it
  // is the first card a visitor reads; the two tiers above it say "tudo do
  // <faixa de baixo>" instead of repeating the same four lines three times.
  precheckStart: {
    name: "PreCheck Start",
    tagline: "A faixa de entrada",
    amount: "R$ 119,99",
    unit: "/mês",
    features: [
      `${PRECHECK_QUOTA.start} pré-consultas por mês`,
      "Anamnese guiada por IA",
      "Resumo estruturado + alertas",
      "Painel clínico PreCheck",
    ],
    catalogIds: ["precheck_start"],
  },
  precheck: {
    name: "PreCheck Basic",
    tagline: "O dobro do volume do Start",
    amount: "R$ 209,99",
    unit: "/mês",
    features: [
      `${PRECHECK_QUOTA.basic} pré-consultas por mês`,
      "Tudo do PreCheck Start",
      "Pré-consultas avulsas quando precisar",
      "Upgrade imediato pelo painel",
    ],
    // Renamed from the legacy bare "precheck" id — see cadastro/lib/plans.ts.
    catalogIds: ["precheck_basic"],
  },
  // Second purchasable PreCheck tier (2026-08-01 PreCheck-billing split). Both
  // tiers are fully active in brain-api's catalog and differ ONLY in the monthly
  // consultation quota (PLAN_PRECHECK_BASIC/ADVANCED, base_limits
  // LIMIT_PRECHECK_CONSULTATIONS), so this renders as a real fourth PriceCard
  // rather than the secondary text link it used to be — a plan the site never
  // priced could not be compared, only stumbled into.
  //
  // As cotas dos dois cards do PreCheck vêm de PRECHECK_QUOTA no topo deste
  // arquivo — ver lá por que elas moram num lugar só e o que mais precisa mudar
  // junto.
  precheckAdvanced: {
    name: "PreCheck Advanced",
    tagline: "Mais volume de pré-consultas",
    // Display-only, like every amount in this file: the charged value is the
    // Stripe Price behind STRIPE_PRICE_MAP["precheck_advanced"], not this string.
    amount: "R$ 599,99",
    unit: "/mês",
    features: [
      `${PRECHECK_QUOTA.advanced} pré-consultas por mês`,
      "Tudo do PreCheck Basic",
      "Pré-consultas avulsas quando precisar",
      "Upgrade imediato pelo painel",
    ],
    catalogIds: ["precheck_advanced"],
  },
  secretaria: {
    name: "secretarIA Mensal",
    // The channel today is the clinic's own chat (Portal Brain). WhatsApp does not work
    // yet (owner, 2026-12-09), so the tagline and the features never name it; the only
    // allowed wording is "WhatsApp em breve". The /cadastro wizard reads this name and
    // tagline too (cadastro/lib/plans.ts).
    tagline: "Secretária virtual da clínica",
    amount: "R$ 149,99",
    unit: "/mês",
    usageNote: SECRETARIA_USAGE_NOTE,
    features: [
      "Respostas com o seu contexto",
      "Agendar, cancelar e remarcar",
      "Sincronização com Google Calendar",
      "Painel da secretarIA",
    ],
    // Must match the plan the deployed STRIPE_PRICE_MAP actually prices and the
    // authenticated CTA's plan prop in components/landing/Pricing.tsx.
    catalogIds: ["secretaria_basico"],
  },
  // The monthly plan paid once a year. The per-appointment fee stays monthly.
  secretariaAnual: {
    name: "secretarIA Anual",
    tagline: "O mesmo plano, pago por ano",
    amount: "R$ 1.498,89",
    unit: "/ano",
    usageNote: SECRETARIA_USAGE_NOTE,
    discountNote: ANNUAL_DISCOUNT_NOTE,
    features: [
      "Tudo da secretarIA Mensal",
      "Um pagamento por ano",
      "Consultas marcadas cobradas mês a mês",
    ],
    catalogIds: ["secretaria_anual"],
  },
  // Both products on one monthly price. Its PreCheck side is the Basic tier, so
  // the quota comes from PRECHECK_QUOTA like the standalone card's.
  combo: {
    name: "PreCheck + secretarIA",
    tagline: "secretarIA + PreCheck Basic",
    amount: "R$ 339,99",
    unit: "/mês",
    usageNote: SECRETARIA_USAGE_NOTE,
    features: [
      "Tudo da secretarIA Mensal",
      `PreCheck Basic: ${PRECHECK_QUOTA.basic} pré-consultas por mês`,
      "Os dois produtos integrados",
    ],
    catalogIds: ["complete_clinic_combo"],
  },
};
