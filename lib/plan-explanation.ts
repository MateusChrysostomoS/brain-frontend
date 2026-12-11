// plan-explanation.ts — "Como a cobrança funciona" on /app/billing (owner, 2026-12-11: "it
// is necessary to mention and explain well how things work for the doctor"). What the fixed
// price covers, that every appointment the secretarIA books costs a fee charged monthly on
// the next invoice (on the yearly plan too), and what is never charged.
//
// Every amount comes from the site's pricing source (app/(site)/_lib/pricing.ts) through the
// same plan-id mapping /app/planos uses: nothing here repeats a price. Pure: no React.

import { PLANS_PAGE_OFFERS } from "@/app/(site)/app/planos/offers";
import { SECRETARIA_APPOINTMENT_FEE, type PricingPlan } from "@/app/(site)/_lib/pricing";

export type PlanExplanationSection = { title: string; lines: string[] };

const YEARLY_PLAN = "secretaria_anual";

function offerFor(planId: string | null | undefined): PricingPlan | null {
  return PLANS_PAGE_OFFERS.find((offer) => offer.plan === planId)?.pricing ?? null;
}

// `plan` is the clinic's main plan and `precheckPlan` a PreCheck tier billed on the same
// subscription (both as GET /entitlements reports them).
export function explainPlan(plan: string, precheckPlan?: string | null): PlanExplanationSection[] {
  const offers = [offerFor(plan), plan === precheckPlan ? null : offerFor(precheckPlan)].filter(
    (offer): offer is PricingPlan => offer !== null,
  );
  if (offers.length === 0) return [];

  const sections: PlanExplanationSection[] = offers.map((offer) => ({
    title: `Valor fixo — ${offer.name}: ${offer.amount}${offer.unit}`,
    lines: offer.features,
  }));

  // Every secretarIA-bearing offer carries the per-appointment note.
  if (!offers.some((offer) => offer.usageNote)) return sections;
  const yearly = plan === YEARLY_PLAN;
  sections.push({
    title: "Consultas marcadas pela secretarIA",
    lines: [
      `Cada consulta que a secretarIA marca custa ${SECRETARIA_APPOINTMENT_FEE}.`,
      yearly
        ? "As consultas do mês são somadas e cobradas todo mês, na fatura seguinte — também no plano anual, em que o valor fixo é pago uma vez por ano."
        : "As consultas do mês são somadas e cobradas na fatura seguinte, junto com a mensalidade.",
      "A consulta só é cobrada se ainda estiver marcada no dia dela.",
    ],
  });
  sections.push({
    title: "Não é cobrado",
    lines: [
      "Consultas que a sua equipe marca.",
      "Consulta cancelada.",
      "Remarcação: a consulta é cobrada uma vez só.",
    ],
  });
  return sections;
}
