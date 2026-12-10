// checkout-cta.ts — pure decisions behind PlanCheckoutCta (no window, no router),
// so the node-environment vitest setup covers them.
//
// Existing-account signal: the Brain-Message console links its clinics here with
// `origem=console` (spec 2026-09-29 §5.1). That person HAS an account — sending
// them to /cadastro fails with email_already_registered — so without a session
// they go to /login and come back to the plans. The console's refresh cookie is
// host-only and never reaches this origin, so `origem` is the only cross-origin
// signal there is; a same-origin cookie session is already found by
// ensureSession() before this is ever asked.

import { catalogIncludesSecretaria } from "./manage-api";
import { assinarPath, parseOffer } from "./offer-routing";

export const CONSOLE_ORIGIN = "console";
export const PLANS_NEXT_PATH = "/#planos";

export function anonymousCheckoutRoute(input: {
  origem: string | null;
  plan: string;
  catalogIds: string[];
}): string {
  if (input.origem === CONSOLE_ORIGIN) {
    const params = new URLSearchParams({ next: PLANS_NEXT_PATH, origem: CONSOLE_ORIGIN });
    return `/login?${params.toString()}`;
  }
  // Everyone else answers "already have an account?" at /assinar first; the values
  // are re-checked against the offer allow-list there (offer-routing.ts).
  return assinarPath(parseOffer(new URLSearchParams({ plan: input.plan, catalog: input.catalogIds.join(",") })));
}

// TASK-093: the Brain hosts the signup and the Stripe return pages of BOTH products,
// but a purchase that carries the secretarIA uses the secretarIA-labelled routes
// (/secretaria/...). They re-export the same pages as /cadastro and /checkout/*, which
// stay for PreCheck and for every link already issued (e-mails, Stripe return URLs).
// The signup route choice lives in offer-routing.ts (accountGateRoutes).
const SECRETARIA_BASE = "/secretaria";

function isSecretariaPurchase(catalogIds: string[]): boolean {
  return catalogIncludesSecretaria(catalogIds);
}

// Where the signup wizard goes after a courtesy-coupon activation (no Stripe round trip).
export function courtesySuccessRoute(catalogIds: string[]): string {
  const base = isSecretariaPurchase(catalogIds) ? `${SECRETARIA_BASE}/checkout/sucesso` : "/checkout/sucesso";
  return `${base}?courtesy=1`;
}

// True for a clinic session (a tenant, not an admin) buying for its OWN clinic: the only
// buyer a plan card looks an entitlement up for, to decide between a checkout and an
// add-product. No session, an admin or a session without a clinic just sees the ordinary
// checkout.
export function isClinicBuyer(session: { tenantId: string; role: string } | null): boolean {
  return Boolean(session && session.tenantId && session.role !== "admin");
}

// `detail` is ManageApiError.message — FastAPI's `detail` string (a stable code).
export function checkoutErrorMessage(status: number, detail: string): string {
  // A live subscription already exists; decideCta normally routes to add-product first.
  if (status === 409 && detail === "has_active_subscription") {
    return "Sua clínica já tem uma assinatura ativa. Recarregue a página para adicionar outro produto a ela.";
  }
  // TASK-115: a first charge is still waiting; a second purchase could charge twice.
  if (status === 409 && detail === "payment_pending") {
    return "Há um pagamento aguardando confirmação. Conclua em Cobrança antes de contratar de novo.";
  }
  // TASK-115 F1: the abandoned signup's own Stripe page was already paid; wait for it.
  if (status === 409 && detail === "checkout_payment_processing") {
    return "O pagamento que você começou no cadastro ainda está sendo confirmado. Aguarde alguns minutos e recarregue a página.";
  }
  if (status === 403 && detail === "billing_role_required") {
    return "Só o responsável pela clínica pode contratar.";
  }
  if (status === 403 && detail === "test_tenant_billing_disabled") {
    return "Esta é uma clínica de teste: a contratação pelo site está desativada.";
  }
  if (status === 503) return "Cobrança ainda não configurada. Fale com a Brain.";
  if (status === 422) return "Plano indisponível no momento.";
  return "Não foi possível iniciar o checkout. Tente novamente.";
}
