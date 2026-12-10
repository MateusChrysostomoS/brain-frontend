// offers.ts — the cards /app/planos shows, in order: the three PreCheck tiers, then
// the secretarIA monthly and yearly plans and the combo. Display data only comes from
// PRICING (never a price computed here); the plan id is what a purchase sends.

import type { OfferPlanId } from "@/lib/offer-routing";
import { PRICING, type PricingPlan } from "../../_lib/pricing";

export const PLANS_PAGE_OFFERS: { plan: OfferPlanId; pricing: PricingPlan }[] = [
  { plan: "precheck_start", pricing: PRICING.precheckStart },
  { plan: "precheck_basic", pricing: PRICING.precheck },
  { plan: "precheck_advanced", pricing: PRICING.precheckAdvanced },
  { plan: "secretaria_basico", pricing: PRICING.secretaria },
  { plan: "secretaria_anual", pricing: PRICING.secretariaAnual },
  { plan: "complete_clinic_combo", pricing: PRICING.combo },
];
