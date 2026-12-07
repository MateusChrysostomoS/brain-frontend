"use client";

// /app/planos — the logged-in plans page (TASK-115). Existing customers, including
// people with several clinics, buy here: /assinar "Sim" -> /login -> here.
//
// Two decisions carry the money risk and are pure (lib/plans-page.ts):
// - plansBoot: which clinic is buying. An account with several clinics is ALWAYS asked
//   ("Para qual clínica é a contratação?"); nothing in the URL takes part in the choice.
// - offerAction: what each plan card may do for that clinic. A live subscription never
//   reaches a second checkout; the yearly plan and the combo go to the team.
//
// The offer (`plan`, `catalog`, `origem`) is only read through parseOffer, which
// allow-lists every value; it only highlights a card and is passed to the buy button.
// Static export: the offer travels in the query string, hence Suspense +
// useSearchParams.

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  clearSession,
  createPortalSession,
  ensurePersonalAccount,
  ensureSession,
  getEntitlements,
  getSession,
  listPersonalMemberships,
  ManageApiError,
  selectPersonalClinic,
  type Entitlements,
  type PersonalAccount,
  type PersonalMembership,
  type Session,
} from "@/lib/manage-api";
import { parseOffer, plansPagePath, type Offer } from "@/lib/offer-routing";
import { offerAction, plansBoot, plansLoginHref, type PlansBoot } from "@/lib/plans-page";
import { BrandHeader } from "../../_components/BrandHeader";
import ClinicAccountShell from "../../_components/ClinicAccountShell";
import { FunnelLoadingCard } from "../../_components/FunnelCards";
import { PlanCheckoutCta } from "../../_components/PlanCheckoutCta";
import { isPurchaseGated } from "../../_lib/launch";
import { PLANS_PAGE_OFFERS } from "./offers";
import "../../checkout/checkout.css";
import "../dashboard-shell.css";
import "./planos.css";

const CONTACT_HREF = "/#contato";

export default function PlanosPage() {
  return (
    <Suspense fallback={<FunnelLoadingCard />}>
      <PlanosInner />
    </Suspense>
  );
}

// Who is signed in, in the order that never picks a clinic silently:
// 1. a clinic session already open in this tab (chosen here, or the clinic in use);
// 2. the personal account, whose clinics are listed and one is CHOSEN;
// 3. only then a clinic session resumed from the refresh cookie (legacy single-clinic
//    login). An older cookie therefore never decides the clinic for an account that
//    can be asked.
async function readBoot(destination: string): Promise<PlansBoot> {
  let session: Session | null = getSession();
  let account: PersonalAccount | null = null;
  let memberships: PersonalMembership[] | null = null;
  const hasClinic = session !== null && (session.role === "admin" || session.tenantId !== "");
  if (!hasClinic) {
    account = await ensurePersonalAccount().catch(() => null);
    if (account) memberships = await listPersonalMemberships();
    else if (!session) session = await ensureSession().catch(() => null);
  }
  return plansBoot({ session, hasPersonalAccount: account !== null, memberships, destination });
}

function PlanosInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const offer = parseOffer(searchParams);
  const destination = plansPagePath(offer);

  // null while the boot is pending.
  const [boot, setBoot] = useState<PlansBoot | null>(null);
  const [bootError, setBootError] = useState(false);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [selectError, setSelectError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let next: PlansBoot;
      try {
        next = await readBoot(destination);
        // Exactly one clinic: it is the clinic, no question to ask.
        if (next.kind === "select") {
          await selectPersonalClinic(next.userId);
          next = { kind: "ready" };
        }
      } catch {
        if (!cancelled) setBootError(true);
        return;
      }
      if (cancelled) return;
      if (next.kind === "login") {
        router.replace(next.href);
        return;
      }
      setBoot(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [destination, router]);

  async function chooseClinic(userId: string) {
    if (selecting) return;
    setSelecting(userId);
    setSelectError(null);
    try {
      await selectPersonalClinic(userId);
      setBoot({ kind: "ready" });
    } catch {
      setSelectError("Não foi possível abrir esta clínica agora. Tente novamente.");
    } finally {
      setSelecting(null);
    }
  }

  if (bootError) {
    return (
      <FunnelMessage title="Não foi possível carregar sua conta">
        <p className="muted mt-s">Verifique sua conexão e tente novamente.</p>
        <div className="checkout-actions">
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
            Tentar novamente
          </button>
        </div>
      </FunnelMessage>
    );
  }
  if (boot === null || boot.kind === "login" || boot.kind === "select") return <FunnelLoadingCard />;
  if (boot.kind === "admin") {
    return (
      <FunnelMessage title="Entre com a conta da clínica para contratar.">
        <div className="checkout-actions">
          <Link href="/admin/dashboard" className="btn btn--outline">
            Voltar ao painel
          </Link>
        </div>
      </FunnelMessage>
    );
  }
  if (boot.kind === "no-clinic") {
    return (
      <FunnelMessage title="Sua conta não tem uma clínica ativa.">
        <div className="checkout-actions">
          <Link href={CONTACT_HREF} className="btn btn--primary">
            Fale com a equipe
          </Link>
        </div>
      </FunnelMessage>
    );
  }
  if (boot.kind === "choose-clinic") {
    return (
      <FunnelMessage title="Para qual clínica é a contratação?">
        <div className="planos-clinics">
          {boot.clinics.map((clinic) => (
            <button
              key={clinic.userId}
              type="button"
              className="btn btn--outline btn--block"
              disabled={selecting !== null}
              onClick={() => void chooseClinic(clinic.userId)}
            >
              {selecting === clinic.userId ? "Abrindo…" : clinic.clinicName}
            </button>
          ))}
        </div>
        {selectError && (
          <p role="alert" className="planos-alert">
            {selectError}
          </p>
        )}
      </FunnelMessage>
    );
  }
  return (
    <ClinicAccountShell>
      <PlansGrid offer={offer} loginHref={plansLoginHref(destination)} />
    </ClinicAccountShell>
  );
}

function FunnelMessage({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <>
      <BrandHeader />
      <main className="checkout-shell">
        <div className="card checkout-card">
          <h1 className="h-sec" style={{ fontSize: 22 }}>
            {title}
          </h1>
          {children}
        </div>
      </main>
    </>
  );
}

function PlansGrid({ offer, loginHref }: { offer: Offer | null; loginHref: string }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [ent, setEnt] = useState<Entitlements | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [portalPending, setPortalPending] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [noBillingAccount, setNoBillingAccount] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const current = getSession();
    if (!current) {
      router.replace(loginHref);
      return;
    }
    setSession(current);
    getEntitlements(current)
      .then((e) => {
        if (!cancelled) setEnt(e);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ManageApiError && e.status === 401) {
          clearSession();
          router.replace(loginHref);
          return;
        }
        setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [router, loginHref]);

  async function openPortal() {
    if (!session || portalPending) return;
    setPortalError(null);
    setPortalPending(true);
    try {
      const url = await createPortalSession(session);
      window.location.assign(url);
      // Leave `portalPending` true — the browser is navigating away to Stripe.
    } catch (e) {
      if (e instanceof ManageApiError && e.status === 409) {
        // no_billing_account: the clinic never went through checkout — nothing to open.
        setNoBillingAccount(true);
      } else {
        setPortalError("Não foi possível abrir o portal de cobrança agora. Tente novamente.");
      }
      setPortalPending(false);
    }
  }

  if (loadError) {
    return (
      <section className="panel">
        <p role="alert" className="muted">
          Não foi possível carregar a assinatura da clínica. Recarregue a página para tentar de novo.
        </p>
      </section>
    );
  }
  // No buy button before the clinic's subscription is known: a live one must never be
  // offered a second checkout.
  if (!ent) {
    return (
      <div className="dash-loading" aria-live="polite" aria-label="Carregando">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <section className="panel planos">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Contratação</span>
          <h1 className="panel-title" style={{ fontSize: 30 }}>
            Planos da Brain
          </h1>
          <p className="muted planos-clinic">Clínica: {ent.clinicName || "—"}</p>
        </div>
      </div>

      <div className="planos-grid">
        {PLANS_PAGE_OFFERS.map(({ plan, pricing }) => {
          const chosen = plan === offer?.plan;
          const catalogIds = chosen && offer ? offer.catalogIds : [plan];
          const action = offerAction(ent, plan, isPurchaseGated(catalogIds));
          return (
            <article key={plan} className={"planos-card" + (chosen ? " is-highlighted" : "")}>
              <div className="planos-tags">
                {chosen && <span className="tag">Escolhido por você</span>}
                {action.kind === "current" && <span className="tag">Plano atual</span>}
                {action.kind === "gated" && <span className="tag">Em breve</span>}
              </div>
              <h2 className="planos-name">{pricing.name}</h2>
              <p className="muted planos-tagline">{pricing.tagline}</p>
              <div className="planos-amount">
                <span className="v">{pricing.amount}</span>
                <span className="u">{pricing.unit}</span>
              </div>
              {pricing.usageNote && <p className="planos-note">{pricing.usageNote}</p>}
              {pricing.discountNote && <p className="planos-discount">{pricing.discountNote}</p>}
              <ul className="planos-feats">
                {pricing.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              <div className="planos-action">
                {(action.kind === "checkout" || action.kind === "add-product") && (
                  <PlanCheckoutCta plan={plan} catalogIds={catalogIds} label="Contratar" featured={chosen} />
                )}
                {action.kind === "blocked" && <p className="planos-message">{action.message}</p>}
                {action.kind === "contact" && (
                  <>
                    <Link href={CONTACT_HREF} className="btn btn--outline btn--block">
                      Fale com a equipe
                    </Link>
                    {!noBillingAccount && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--block btn--sm"
                        onClick={() => void openPortal()}
                        disabled={portalPending}
                      >
                        {portalPending ? "Abrindo…" : "Abrir portal de cobrança"}
                      </button>
                    )}
                  </>
                )}
                {action.kind === "gated" && (
                  <Link href={CONTACT_HREF} className="btn btn--outline btn--block">
                    Falar com a equipe
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {portalError && (
        <p role="alert" className="planos-alert">
          {portalError}
        </p>
      )}
    </section>
  );
}
