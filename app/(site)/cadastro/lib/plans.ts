// plans.ts — resolves the `?plan=` / `?catalog=` query params the /cadastro
// wizard is opened with (anonymous buyers reach it from /assinar's "Não" answer,
// links built by offer-routing.ts accountGateRoutes; /assinar reads the same
// params through resolvePlan to show the chosen plan). Display-only labels;
// the commercial source of truth stays brain-api's catalog (services/catalog.py).

import type { CatalogPlanId } from "@/lib/manage-api";
import { isOfferPlanId, parseOffer, type OfferPlanId } from "@/lib/offer-routing";
import { PRICING, type PricingPlan } from "../../_lib/pricing";
import { isPurchaseGated } from "../../_lib/launch";

// Plans this wizard can actually check out. The secretarIA ones, the combo
// included, are still subject to the launch gate (_lib/launch.ts), which the
// pages apply before showing the wizard.
//
// PreCheck is now three purchasable tiers (precheck_start/precheck_basic/
// precheck_advanced, 2026-09-03) — see resolvePlan below for the
// `?plan=precheck` backward-compat mapping.
//
// Keyed by OfferPlanId so tsc keeps it in lockstep with the offer allow-list
// (lib/offer-routing.ts). Never index it with a raw URL value: parseOffer first.
const PURCHASABLE_PLANS: Record<OfferPlanId, { label: string; tagline: string }> = {
  precheck_start: {
    label: "PreCheck Start",
    tagline: "Cota mensal de pré-consultas",
  },
  precheck_basic: {
    label: "PreCheck Basic",
    tagline: "O dobro do volume mensal do Start",
  },
  precheck_advanced: {
    label: "PreCheck Advanced",
    tagline: "Cota mensal maior de pré-consultas",
  },
  secretaria_basico: {
    label: PRICING.secretaria.name,
    tagline: PRICING.secretaria.tagline,
  },
  secretaria_anual: {
    label: PRICING.secretariaAnual.name,
    tagline: PRICING.secretariaAnual.tagline,
  },
  complete_clinic_combo: {
    label: PRICING.combo.name,
    tagline: PRICING.combo.tagline,
  },
};

export type ResolvedPlan = {
  planId: CatalogPlanId | string;
  label: string;
  tagline: string;
  catalogIds: string[];
};

// Resolves the plan + catalog_ids to submit from the wizard's query params.
// Returns null when `plan` is missing or not a known purchasable id — the page
// shows an inline error instead of guessing. The allow-listing (legacy
// `?plan=precheck` alias, unknown catalog ids dropped, plan prepended, max 4)
// is parseOffer's; this only adds the display labels.
export function resolvePlan(searchParams: URLSearchParams): ResolvedPlan | null {
  const offer = parseOffer(searchParams);
  if (!offer) return null;
  const meta = PURCHASABLE_PLANS[offer.plan];
  return { planId: offer.plan, label: meta.label, tagline: meta.tagline, catalogIds: offer.catalogIds };
}

// ── Escolha de plano dentro da família (passo `plan` do wizard) ──────────────

// Preço/bullets por id de plano, derivados de PRICING em vez de redigitados: a
// vitrine e o wizard têm de prometer a MESMA coisa. `catalogIds[0]` é o id do
// plano em toda entrada que tem checkout ligado.
const PRICING_BY_PLAN_ID: Record<string, PricingPlan> = Object.fromEntries(
  Object.values(PRICING)
    .filter((p) => (p.catalogIds?.length ?? 0) > 0)
    .map((p) => [p.catalogIds![0], p]),
);

// Legitimate swaps: plans that are commercial alternatives to each other within
// the SAME product. PreCheck has three tiers (since 2026-09-03); secretarIA has
// one plan paid monthly or yearly (TASK-115). The combo belongs to no family: it
// bundles two products rather than being an alternative inside one. The order
// here is the order the choice step renders, matching the storefront: smallest
// quota first, and monthly before yearly.
//
// Por que a escolha vive AQUI, antes do primeiro card, e não depois:
// `PATCH /public/signup-intents/{id}` recusa mudança de plano com
// `plan_change_not_allowed` (brain-api services/signup.py::update_intent_catalog).
// O plano viaja no POST que CRIA a conta — este é o último instante em que ele
// ainda pode mudar sem apagar e refazer o cadastro.
const PLAN_FAMILIES: readonly (readonly OfferPlanId[])[] = [
  ["precheck_start", "precheck_basic", "precheck_advanced"],
  ["secretaria_basico", "secretaria_anual"],
];

// Um plano oferecível no passo de escolha: o ResolvedPlan que o wizard usaria,
// mais o que a pessoa precisa ver para escolher.
export type PlanChoice = ResolvedPlan & {
  amount: string;
  unit: string;
  features: string[];
  // A charge on top of `amount` and the saving of a longer interval, when the
  // plan has them (see PricingPlan): the buyer has to see both next to the price.
  usageNote?: string;
  discountNote?: string;
};

// As alternativas que o passo de escolha deve mostrar para `plan`.
// Devolve [] quando não há decisão a tomar (família desconhecida, ou uma só
// opção comprável) — o wizard então pula o passo inteiro.
//
// `incoming.catalogIds` pode carregar add-ons vindos de um `?catalog=`; eles são
// HERDADOS pela alternativa em vez de descartados. Nenhuma família com escolha
// oferece add-ons hoje, mas perder um `?catalog=` em silêncio ao trocar de faixa
// seria uma cobrança a menos que ninguém veria.
export function planChoices(incoming: ResolvedPlan): PlanChoice[] {
  const familia = PLAN_FAMILIES.find((f) => (f as readonly string[]).includes(incoming.planId));
  if (!familia) return [];

  const addons = incoming.catalogIds.filter(
    (id) => id !== incoming.planId && !isOfferPlanId(id),
  );

  const opcoes = familia.flatMap((planId) => {
    const meta = PURCHASABLE_PLANS[planId];
    const preco = PRICING_BY_PLAN_ID[planId];
    // Um plano que a vitrine não precifica não pode ser comparado — e um plano
    // ainda barrado pelo portão de lançamento não pode ser vendido.
    if (!meta || !preco || isPurchaseGated([planId])) return [];
    return [
      {
        planId,
        label: meta.label,
        tagline: meta.tagline,
        catalogIds: [planId, ...addons],
        amount: preco.amount,
        unit: preco.unit,
        features: preco.features,
        usageNote: preco.usageNote,
        discountNote: preco.discountNote,
      },
    ];
  });

  return opcoes.length > 1 ? opcoes : [];
}

// True for any PreCheck plan variant (precheck_basic, precheck_advanced, and —
// defensively — the legacy bare "precheck" id). PreCheck has no WhatsApp/Meta
// eligibility questionnaire to answer: that flow exists only to gate
// secretarIA's WhatsApp Coexistence requirement, so CadastroWizard and
// SummaryStep both use this to skip/hide it for a PreCheck purchase.
export function isPrecheckPlan(plan: ResolvedPlan): boolean {
  return plan.planId.startsWith("precheck");
}
