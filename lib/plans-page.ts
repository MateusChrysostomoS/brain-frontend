// plans-page.ts — the two pure decisions behind the logged-in plans page /app/planos
// (TASK-115). No React, no window, no fetch: the node-environment vitest covers them.
//
// - plansBoot: WHICH clinic is buying. A purchase names its clinic, so an account with
//   several clinics is always asked, never given a remembered or first-listed one, and
//   nothing in the URL takes part in that choice.
// - offerAction: what a plan card may do for that clinic. A live subscription never
//   reaches a second checkout; a plan change it cannot make by itself goes to the team.

import {
  decideCta,
  isPlanSwitchOnly,
  LIVE_SUBSCRIPTION_STATUSES,
} from "./add-product";
import type { Entitlements, PersonalAccount, PersonalMembership, Session } from "./manage-api";
import { PLANS_PAGE_PATH, plansDestination, type OfferPlanId } from "./offer-routing";

export type OfferAction =
  | { kind: "gated" }
  | { kind: "current" }
  | { kind: "checkout" }
  | { kind: "add-product" }
  | { kind: "blocked"; message: string }
  | { kind: "contact" };

export function offerAction(ent: Entitlements | null, plan: OfferPlanId, gated: boolean): OfferAction {
  // Pre-launch gate first: no path on this page may reach checkout or add-product.
  if (gated) return { kind: "gated" };
  if (!ent || !LIVE_SUBSCRIPTION_STATUSES.has(ent.status)) return { kind: "checkout" };
  if (ent.plan === plan || ent.precheckPlan === plan) return { kind: "current" };
  if (isPlanSwitchOnly(plan)) return { kind: "contact" };
  const decision = decideCta(ent, plan);
  if (decision.kind === "add-product") return { kind: "add-product" };
  if (decision.kind === "blocked") return { kind: "blocked", message: decision.message };
  // decideCta's "checkout" for a LIVE subscription (a tier change, a second product on a
  // clinic that has both) would open a second subscription: the team handles it.
  return { kind: "contact" };
}

// Ruling R15: a purchase on this page has no test period (only NEW accounts get the
// WhatsApp test window the landing promises), so every card that can actually be
// bought and includes secretarIA says that billing starts at once. Cards that only
// lead to the team, are gated, current or blocked show nothing.
export const NO_TRIAL_NOTE =
  "Sem período de teste: a cobrança começa assim que você confirmar o pagamento.";

const SECRETARIA_OFFERS: ReadonlySet<OfferPlanId> = new Set<OfferPlanId>([
  "secretaria_basico",
  "secretaria_anual",
  "complete_clinic_combo",
]);

export function noTrialNote(plan: OfferPlanId, action: OfferAction): string | null {
  const buyable = action.kind === "checkout" || action.kind === "add-product";
  return buyable && SECRETARIA_OFFERS.has(plan) ? NO_TRIAL_NOTE : null;
}

// /login, coming back to the plans page. `destination` is re-checked against the
// allow-list and rebuilt (offer-routing.ts) — raw input never travels in `next`.
export function plansLoginHref(destination: string): string {
  const next = plansDestination(destination) ?? PLANS_PAGE_PATH;
  return `/login?${new URLSearchParams({ next })}`;
}

export type PlansBoot =
  | { kind: "ready" }
  | { kind: "admin" }
  | { kind: "login"; href: string }
  | { kind: "no-clinic" }
  | { kind: "select"; userId: string }
  | { kind: "choose-clinic"; clinics: { userId: string; clinicName: string }[] };

export function plansBoot(input: {
  session: Session | null;
  hasPersonalAccount: boolean;
  memberships: PersonalMembership[] | null;
  destination: string;
}): PlansBoot {
  const { session } = input;
  if (session?.role === "admin") return { kind: "admin" };
  if (session?.tenantId) return { kind: "ready" };
  if (!input.hasPersonalAccount) {
    // A session WITHOUT a clinic (the legacy-login fallback for a forced password
    // change can leave one) has signed in already: /login would only send it back
    // here, so it is told there is no clinic to buy for instead.
    if (session) return { kind: "no-clinic" };
    return { kind: "login", href: plansLoginHref(input.destination) };
  }
  const clinics: { userId: string; clinicName: string }[] = [];
  for (const m of input.memberships ?? []) {
    if (m.status === "active" && m.userId) clinics.push({ userId: m.userId, clinicName: m.clinicName });
  }
  if (clinics.length === 0) return { kind: "no-clinic" };
  if (clinics.length === 1) return { kind: "select", userId: clinics[0].userId };
  return { kind: "choose-clinic", clinics };
}

export type PlansBootDeps = {
  getSession: () => Session | null;
  ensurePersonalAccount: () => Promise<PersonalAccount | null>;
  listPersonalMemberships: () => Promise<PersonalMembership[]>;
  ensureSession: () => Promise<Session | null>;
};

// Who is signed in, in the order that never picks a clinic silently:
// 1. a clinic session already open in this tab (chosen here, or the clinic in use);
// 2. the personal account, whose clinics are listed and one is CHOSEN;
// 3. only then a clinic session resumed from the refresh cookie (legacy single-clinic
//    login), so an older cookie never decides the clinic for an account that can be asked.
// A FAILED account probe (network, 5xx) is not "no account": it rejects, and the page
// shows its retry screen instead of falling through to step 3. The resume itself
// answers null on 401, which is the only "no account" there is.
export async function readPlansBoot(deps: PlansBootDeps, destination: string): Promise<PlansBoot> {
  let session = deps.getSession();
  let account: PersonalAccount | null = null;
  let memberships: PersonalMembership[] | null = null;
  const hasClinic = session !== null && (session.role === "admin" || session.tenantId !== "");
  if (!hasClinic) {
    account = await deps.ensurePersonalAccount();
    if (account) memberships = await deps.listPersonalMemberships();
    else if (!session) session = await deps.ensureSession().catch(() => null);
  }
  return plansBoot({ session, hasPersonalAccount: account !== null, memberships, destination });
}

export type SignedInProbeDeps = Pick<PlansBootDeps, "getSession" | "ensurePersonalAccount" | "ensureSession">;

// /assinar's question "is this visitor signed in?" (ruling R4: a live personal account
// counts, so a person with several clinics and none picked is signed in too). Asked in
// readPlansBoot's order, because /assinar then navigates client-side to /app/planos and
// readPlansBoot sees the SAME in-memory session:
// 1. a clinic session already open in this tab;
// 2. the personal account — when it exists, the refresh cookie is NOT resumed, so an
//    older cookie clinic never lands in memory and /app/planos still asks which clinic;
// 3. only with no account, the clinic session from the refresh cookie (legacy login).
// A failed account probe answers "signed out" without touching the cookie (the
// question card is shown; the page never stays on the spinner).
export async function probeSignedIn(deps: SignedInProbeDeps): Promise<boolean> {
  if (deps.getSession()) return true;
  let account: PersonalAccount | null;
  try {
    account = await deps.ensurePersonalAccount();
  } catch {
    return false;
  }
  if (account) return true;
  return (await deps.ensureSession().catch(() => null)) !== null;
}
