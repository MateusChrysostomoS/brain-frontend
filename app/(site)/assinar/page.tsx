"use client";

// /assinar — the account question between a "buy" click and the signup wizard
// (TASK-115). Anonymous plan CTAs and /cadastro links without `novo=1` land here;
// a signed-in visitor is sent on to /app/planos and never sees the question.
//
// Static export has no dynamic route segments, so the offer travels in the query
// string (same convention as /cadastro) and is only read through parseOffer, which
// allow-lists every value. Wrapped in Suspense because useSearchParams requires it.

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ensurePersonalAccount, ensureSession, getSession } from "@/lib/manage-api";
import { accountGateRoutes, parseOffer, plansPagePath, type Offer } from "@/lib/offer-routing";
import { probeSignedIn } from "@/lib/plans-page";
import { BrandHeader } from "../_components/BrandHeader";
import { FunnelLoadingCard, LaunchWaitlistCard, PlanNotFoundCard } from "../_components/FunnelCards";
import { isPurchaseGated } from "../_lib/launch";
import { resolvePlan } from "../cadastro/lib/plans";
import { assinarView } from "./view";
import "../checkout/checkout.css";

export default function AssinarPage() {
  return (
    <Suspense fallback={<FunnelLoadingCard />}>
      <AssinarInner />
    </Suspense>
  );
}

// Signed in? Decided by probeSignedIn (lib/plans-page.ts) in the order /app/planos
// uses, so this probe never leaves a cookie-restored clinic in memory for a personal
// account that must still be asked which clinic is buying.
const SIGNED_IN_PROBE_DEPS = { getSession, ensurePersonalAccount, ensureSession };

function AssinarInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const offer = parseOffer(searchParams);
  const plan = resolvePlan(searchParams);
  // null while the probe is pending: the question must not flash for a logged-in visitor.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void probeSignedIn(SIGNED_IN_PROBE_DEPS).then((answer) => {
      if (!cancelled) setSignedIn(answer);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const view =
    signedIn === null
      ? null
      : assinarView({ offer, gated: offer !== null && isPurchaseGated(offer.catalogIds), signedIn });
  const plansPath = plansPagePath(offer);

  useEffect(() => {
    if (view === "planos") router.replace(plansPath);
  }, [view, plansPath, router]);

  if (view === null || view === "planos") return <FunnelLoadingCard />;
  // `!offer || !plan` only narrows the types: assinarView already answers "invalid".
  if (view === "invalid" || !offer || !plan) return <PlanNotFoundCard />;
  if (view === "waitlist") return <LaunchWaitlistCard planHint={offer.catalogIds.join(",")} />;
  return <AccountQuestionCard offer={offer} planLabel={plan.label} />;
}

function AccountQuestionCard({ offer, planLabel }: { offer: Offer; planLabel: string }) {
  const { existingAccount, newAccount } = accountGateRoutes(offer);
  return (
    <>
      <BrandHeader />
      <main className="checkout-shell">
        <div className="card checkout-card">
          <h1 className="h-sec" style={{ fontSize: 22 }}>
            Você já tem conta na Brain (PreCheck ou secretarIA)?
          </h1>
          <p className="muted mt-s">Plano escolhido: {planLabel}</p>
          <div className="checkout-actions">
            <Link href={existingAccount} className="btn btn--primary">
              Sim, já tenho conta
            </Link>
            <Link href={newAccount} className="btn btn--outline">
              Não, quero criar minha conta
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
