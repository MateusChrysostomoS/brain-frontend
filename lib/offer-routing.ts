// offer-routing.ts — the ONLY place that decides which plan / catalog / slug values
// may travel in a purchase-funnel URL, and where each funnel path leads (/assinar
// account gate, /app/planos, the signup wizard). Pure: no window, no router.
//
// Security rule (spec §7.1 / §7.6): every value is checked by MEMBERSHIP in a fixed
// list or by a strict regex, and every URL this module returns is REBUILT from those
// checked values in a fixed key order — raw input is never echoed. A plan id is never
// looked up as an object key (`?plan=constructor` / `__proto__` must not resolve).

import { catalogRequiresWhatsappCoexistence } from "./manage-api";
import { safeNextPath } from "./safe-next";

export const OFFER_PLAN_IDS = [
  "precheck_start",
  "precheck_basic",
  "precheck_advanced",
  "secretaria_basico",
  "secretaria_anual",
  "complete_clinic_combo",
] as const;
export type OfferPlanId = (typeof OFFER_PLAN_IDS)[number];

export const OFFER_ADDON_IDS = ["analytics_bi_advanced"] as const;

export type Offer = {
  plan: OfferPlanId;
  catalogIds: string[];
  templateSlug?: string;
  origem?: "console";
};

const PLAN_SET: ReadonlySet<string> = new Set(OFFER_PLAN_IDS);
const CATALOG_SET: ReadonlySet<string> = new Set([...OFFER_PLAN_IDS, ...OFFER_ADDON_IDS]);
const MAX_CATALOG_IDS = 4;
const TEMPLATE_SLUG_RE = /^[a-z0-9-]{1,100}$/;
// Legacy bare id from stale links: it means the Basic tier (brain-api LEGACY_PLAN_ALIASES).
const LEGACY_PLAN_ALIASES: ReadonlyMap<string, OfferPlanId> = new Map([["precheck", "precheck_basic"]]);

export const ASSINAR_PATH = "/assinar";
export const PLANS_PAGE_PATH = "/app/planos";
const SIGNUP_PATH = "/cadastro";
const SECRETARIA_SIGNUP_PATH = "/secretaria/cadastro";
// Resolution probe only — never navigated to.
const PROBE_ORIGIN = "https://brain.invalid";

export function isOfferPlanId(value: string): value is OfferPlanId {
  return PLAN_SET.has(value);
}

export function parseOffer(params: URLSearchParams): Offer | null {
  const rawPlan = params.get("plan");
  if (!rawPlan) return null;
  const aliased = LEGACY_PLAN_ALIASES.get(rawPlan) ?? rawPlan;
  if (!isOfferPlanId(aliased)) return null;
  const plan = aliased;

  // The plan is always catalogIds[0] (convention used by plans.ts and /criar-clinica),
  // so the cap below can never drop it.
  const rest: string[] = [];
  for (const piece of (params.get("catalog") ?? "").split(",")) {
    const id = piece.trim();
    if (id !== plan && CATALOG_SET.has(id) && !rest.includes(id)) rest.push(id);
  }

  const offer: Offer = { plan, catalogIds: [plan, ...rest].slice(0, MAX_CATALOG_IDS) };
  const slug = params.get("precheck_template_slug");
  if (slug && TEMPLATE_SLUG_RE.test(slug)) offer.templateSlug = slug;
  if (params.get("origem") === "console") offer.origem = "console";
  return offer;
}

// Fixed key order: plan, catalog, precheck_template_slug, origem.
function offerQuery(offer: Offer, opts: { withSlug: boolean }): URLSearchParams {
  const query = new URLSearchParams();
  query.set("plan", offer.plan);
  query.set("catalog", offer.catalogIds.join(","));
  if (opts.withSlug && offer.templateSlug) query.set("precheck_template_slug", offer.templateSlug);
  if (offer.origem) query.set("origem", offer.origem);
  return query;
}

export function assinarPath(offer: Offer | null): string {
  return offer ? `${ASSINAR_PATH}?${offerQuery(offer, { withSlug: true })}` : ASSINAR_PATH;
}

// The plans page never carries the template slug; `origem` only travels with a valid offer.
export function plansPagePath(offer: Offer | null): string {
  return offer ? `${PLANS_PAGE_PATH}?${offerQuery(offer, { withSlug: false })}` : PLANS_PAGE_PATH;
}

export function accountGateRoutes(offer: Offer): { existingAccount: string; newAccount: string } {
  const existingAccount = `/login?${new URLSearchParams({ next: plansPagePath(offer) })}`;
  // TASK-093: a purchase that carries the secretarIA signs up on the secretarIA-labelled route.
  const base = catalogRequiresWhatsappCoexistence(offer.catalogIds) ? SECRETARIA_SIGNUP_PATH : SIGNUP_PATH;
  const query = offerQuery(offer, { withSlug: true });
  query.set("novo", "1");
  return { existingAccount, newAccount: `${base}?${query}` };
}

// /cadastro without `novo=1` is an old or direct link: send it through the account gate.
// `novo=1` is what the gate's "Não" adds, so it never redirects (no loop).
export function cadastroGateRedirect(params: URLSearchParams): string | null {
  if (params.get("novo") === "1") return null;
  return assinarPath(parseOffer(params));
}

// Where /login may send someone into the plans page. Only a safeNextPath-approved
// value whose pathname is exactly /app/planos qualifies, and the result is rebuilt
// from the allow-listed offer — never the raw input.
export function plansDestination(rawNext: string | null | undefined): string | null {
  const safe = safeNextPath(rawNext);
  if (!safe) return null;
  let url: URL;
  try {
    url = new URL(safe, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN) return null;
  if (url.pathname.replace(/\/+$/, "") !== PLANS_PAGE_PATH) return null;
  return plansPagePath(parseOffer(url.searchParams));
}
