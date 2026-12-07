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

import { catalogRequiresWhatsappCoexistence } from "./manage-api";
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
  return catalogRequiresWhatsappCoexistence(catalogIds);
}

// Where the signup wizard goes after a courtesy-coupon activation (no Stripe round trip).
export function courtesySuccessRoute(catalogIds: string[]): string {
  const base = isSecretariaPurchase(catalogIds) ? `${SECRETARIA_BASE}/checkout/sucesso` : "/checkout/sucesso";
  return `${base}?courtesy=1`;
}

// Who is about to buy from a plan card, as far as the trial promise is concerned.
// - "new-clinic": the explicit `intencao=nova-clinica` creation (personal account), which
//   starts a trial like a cold signup;
// - "clinic": a clinic session (tenant, not admin) buying for its OWN clinic. brain-api's
//   logged-in checkout of an existing clinic has NO trial: the card is charged at once;
// - "visitor": everyone else (no session, an admin, a session without a clinic). Their
//   click leads to the signup funnel, which does start a trial.
export type CheckoutAudience = "new-clinic" | "clinic" | "visitor";

export function checkoutAudience(input: {
  newClinic: boolean;
  session: { tenantId: string; role: string } | null;
}): CheckoutAudience {
  if (input.newClinic) return "new-clinic";
  const s = input.session;
  if (s && s.tenantId && s.role !== "admin") return "clinic";
  return "visitor";
}

// The "Sem cobrança agora" notice is only true where a trial starts. `null` = the session
// is not known yet: render nothing rather than flash a promise that may be false.
export function showsTrialNotice(audience: CheckoutAudience | null): boolean {
  return audience === "visitor" || audience === "new-clinic";
}

// `detail` is ManageApiError.message — FastAPI's `detail` string (a stable code).
export function checkoutErrorMessage(status: number, detail: string): string {
  // A live subscription already exists; decideCta normally routes to add-product first.
  if (status === 409 && detail === "has_active_subscription") {
    return "Sua clínica já tem uma assinatura ativa. Recarregue a página para adicionar outro produto a ela.";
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
