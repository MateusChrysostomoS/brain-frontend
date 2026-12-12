// billing-products.ts — which products a clinic PAYS for, and what the fixed price of each
// plan is (TASK-119). /app/billing shows one column per product and nothing about a
// product the clinic does not have. Prices come from the site's pricing source through the
// same plan mapping /app/planos uses: nothing here repeats an amount. Pure: no React.

import { PLANS_PAGE_OFFERS } from "@/app/(site)/app/planos/offers";
import type { PricingPlan } from "@/app/(site)/_lib/pricing";

export type BillingProduct = "secretaria" | "precheck";

type ProductAccess = { secretaria: boolean; precheck: boolean };

// secretarIA first: it is the product with a charge that grows during the month.
export function billingProducts(ent: ProductAccess): BillingProduct[] {
  const products: BillingProduct[] = [];
  if (ent.secretaria) products.push("secretaria");
  if (ent.precheck) products.push("precheck");
  return products;
}

export type FixedPrice = { planId: string; name: string; amount: string; unit: string };

function offerFor(planId: string | null | undefined): PricingPlan | null {
  return PLANS_PAGE_OFFERS.find((offer) => offer.plan === planId)?.pricing ?? null;
}

// One line per plan on the subscription: the main plan and, for a clinic with both
// products bought apart, the PreCheck tier. The combo is one plan, so one line.
export function fixedPrices(plan: string, precheckPlan?: string | null): FixedPrice[] {
  const ids = plan === precheckPlan ? [plan] : [plan, precheckPlan];
  return ids.flatMap((id): FixedPrice[] => {
    const offer = offerFor(id);
    return offer && id ? [{ planId: id, name: offer.name, amount: offer.amount, unit: offer.unit }] : [];
  });
}

// "Novo período" note: shown for the first days after the monthly numbers went back to
// zero, and only until the person closes it (remembered per period by the caller).
export const PERIOD_RESET_NOTE_DAYS = 5;

export function isPeriodFresh(periodStartIso: string | null | undefined, now: Date): boolean {
  if (!periodStartIso) return false;
  const start = new Date(periodStartIso).getTime();
  if (Number.isNaN(start)) return false;
  const age = now.getTime() - start;
  return age >= 0 && age < PERIOD_RESET_NOTE_DAYS * 24 * 60 * 60 * 1000;
}

export function formatDayMonth(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
