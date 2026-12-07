"use client";

// /cadastro — self-service signup wizard (Feature 0). Opened by the "Não" answer
// on /assinar as `?plan=<catalogPlanId>&catalog=<comma,list>&novo=1`. Without
// `novo=1` (old link, bookmark, external storefront) it redirects to /assinar so
// the visitor is first asked whether they already have an account (TASK-115).
// Static export has no dynamic route segments, so plan selection travels entirely
// via query params (the repo's existing `?id=` convention, e.g. /admin/tenants?id=).
// Wrapped in Suspense because useSearchParams requires it (same pattern as
// /checkout/sucesso).
//
// PRE-LAUNCH GATE (see app/(site)/_lib/launch.ts): PlanCheckoutCta stops the buy
// buttons before they ever navigate anywhere, but it is NOT the only door — a
// bookmarked `novo=1` link reaches the wizard directly. So the wizard itself is
// gated too, with the SAME per-product rule the CTA uses: a secretarIA-bearing
// `?plan=` never renders CadastroWizard (no registration, no signup intent, no
// Stripe) and offers the waitlist capture instead, while a PreCheck link goes
// straight through to the wizard.

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cadastroGateRedirect } from "@/lib/offer-routing";
import { FunnelLoadingCard, LaunchWaitlistCard, PlanNotFoundCard } from "../_components/FunnelCards";
import { isPurchaseGated } from "../_lib/launch";
import { CadastroWizard } from "./_components/CadastroWizard";
import { resolvePlan } from "./lib/plans";
import "../checkout/checkout.css";

export default function CadastroPage() {
  return (
    <Suspense fallback={<FunnelLoadingCard />}>
      <CadastroInner />
    </Suspense>
  );
}

function CadastroInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Resolved before any early return, so the effect below always runs.
  const redirect = cadastroGateRedirect(searchParams);
  const plan = resolvePlan(searchParams);
  // Vem da vitrine do PreCheck (/comecar). Validado no formato dos slugs de
  // template antes de viajar: um valor arbitrário na URL não deve chegar à API.
  const rawTemplate = searchParams.get("precheck_template_slug");
  const precheckTemplateSlug =
    rawTemplate && /^[a-z0-9-]{1,100}$/.test(rawTemplate) ? rawTemplate : undefined;

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  if (redirect) return <FunnelLoadingCard />;

  // Checked AFTER the plan is resolved — the gate is per product now, so which
  // plan the link carried is exactly what decides the answer. An unknown plan
  // id falls through to "Plano não encontrado" below (the honest answer once
  // part of the catalog is genuinely purchasable). `planId` is included
  // alongside `catalogIds` for the same reason PlanCheckoutCta does it: a
  // `?catalog=` list may name add-ons only, never contradicting the plan.
  if (plan && isPurchaseGated([plan.planId, ...plan.catalogIds])) {
    return <LaunchWaitlistCard planHint={plan.catalogIds.join(",")} />;
  }

  if (!plan) return <PlanNotFoundCard />;

  return <CadastroWizard plan={plan} precheckTemplateSlug={precheckTemplateSlug} />;
}
