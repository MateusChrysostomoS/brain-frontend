// manage-api (brain-api) client — typed client for the Brain platform's identity +
// entitlements + demo-capture API. Base URL is env-driven
// (NEXT_PUBLIC_MANAGE_API_BASE_URL); no hardcoded domain. See brain-api/CONTRACTS.md.
//
// Endpoints consumed here:
//   POST /auth/token     -> { access_token, refresh_token, expires_in } (login)
//   POST /auth/refresh   -> new token pair (rotate-on-use)    (internal, via manageFetch)
//   POST /auth/logout    -> revoke the refresh token          (logout)
//   GET  /auth/me        -> identity (user + tenant)          (getMe)
//   GET  /entitlements   -> resolved product access + plan    (getEntitlements)
//   POST /billing/checkout -> Stripe Checkout URL             (createCheckoutSession)
//   POST /billing/add-product -> add the other product (addProductToSubscription)
//   POST /billing/portal   -> Stripe Billing Portal URL       (createPortalSession)
//   POST /billing/privacy-acceptance -> record the accepted privacy text (acceptPrivacyPolicy)
//   POST /doctor/secretaria/hub-token -> secretarIA hub token (getSecretariaHubToken)
//   POST /demo-requests  -> lead-capture confirmation         (submitDemoRequest)
//   POST /public/launch-waitlist -> pre-launch waitlist capture (submitLaunchWaitlist)
//   GET  /public/checkout-config         -> trial length + add-on availability (getCheckoutConfig, getCheckoutTrialDays)
//   POST /public/signup-intents          -> register lead + session  (registerSignup)
//   PATCH /public/signup-intents/{id}    -> update add-on selection  (updateSignupIntentCatalog)
//   POST /doctor/onboarding/intake       -> attach wizard intake     (attachSignupIntake)
//   POST /public/checkout-sessions       -> Stripe Checkout URL      (createPublicCheckoutSession)
//   GET  /public/onboarding-status       -> async webhook activation (getOnboardingStatus)
//   POST /public/courtesy-redemptions    -> ativação por cupom (redeemCourtesyCoupon)
//   POST /auth/exchange-onboarding-token -> real session, one-time   (exchangeOnboardingToken)
//   GET  /doctor/onboarding/test-window          -> activation test-window state (getTestWindow)
//   POST /doctor/onboarding/test-window/restart  -> restart the test window      (restartTestWindow)
//   GET  /billing/precheck/usage    -> PreCheck plan quota/usage/top-ups (getPrecheckBillingUsage)
//   POST /billing/precheck/topup    -> Stripe Checkout URL for N avulso units   (createPrecheckTopupSession)
//   POST /billing/precheck/upgrade  -> upgrade precheck_basic -> precheck_advanced (upgradePrecheckPlan)
//   POST /auth/password-reset/request -> { detail } always, anti-enumeration (requestPasswordReset)
//   POST /auth/password-reset/verify-code -> { reset_token }; 400 wrong/expired code (verifyResetCode)
//   POST /auth/password-reset/confirm -> { detail }; 400 invalid token, 422 weak password (confirmPasswordReset)

// inbound-leads.ts imports only types from this module, so there is no runtime cycle.
import { inboundLeadsQuery } from "./inbound-leads";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// Brain role names (mirror brain-api). `admin` is platform-level (no tenant);
// doctor/manager/secretary are tenant-scoped portal users (role-taxonomy
// transition — legacy tokens/rows may still carry tenant_owner/tenant_staff for
// ~30min post-deploy; every gate that reads Role/role must accept both, see
// below).
//
// `secretary` (2026-08-14) is the clinic's HUMAN receptionist: full run of the
// secretarIA portal (agenda, configuração, team invites, billing, onboarding
// pause) but NEVER the clinical surface — it is deliberately absent from the
// allow-list of /doctor/anamneses and from the PreCheck handoff, mirroring
// brain-api's `deny_secretary`. A secretary also never has a professionalId.
export type Role = "admin" | "doctor" | "manager" | "secretary";

export type Session = {
  // Personal-account clinic sessions renew by reselecting this exact membership.
  accountUserId?: string;
  token: string;
  tenantId: string;
  email: string;
  // Decoded from the JWT `role` claim at login — drives post-login portal routing
  // (admin -> /admin/dashboard, doctor|manager -> /doctor/perfil). Legacy
  // tokens minted before the role-taxonomy migration may still carry
  // tenant_owner/tenant_staff — gates accept both during the transition window.
  role: string;
  // Whether this session may be renewed from the `__Host-refresh_token` cookie
  // (CONTRACTS §2.1c). Absent/true for every normally minted session — the token
  // itself is never held here, so there is nothing to store.
  //
  // FALSE for exactly one case, and it matters: the impersonated "Modo médico"
  // doctor session has no refresh leg of its own, while the cookie still holds
  // the ADMIN's. Renewing it would hand back an admin session under the doctor's
  // identity — silently changing who the browser is, mid-request.
  refreshable?: boolean;
  // Decoded from the JWT `professional_id` claim (Onboarding & Multi-Professional
  // contract §6) — set when this user is bound to a specific secretarIA
  // professional (a non-owner invitee, or an owner who self-bound). null/absent
  // means "not bound to a professional" (e.g. an owner who only administers).
  professionalId?: string | null;
  // Decoded from the JWT `is_owner` claim (role-taxonomy contract) — the clinic's
  // owner (who bought the subscription). Gates billing/pause/invites. Absent on
  // legacy tokens (pre-migration) — defaults to false; callers that need the old
  // "dono" gate also check `role === "tenant_owner"` during the transition.
  isOwner?: boolean;
  // Decoded from the JWT `is_manager` claim (role-taxonomy contract) — "also a
  // manager": a doctor with manager powers on top of the normal doctor access.
  // Absent on legacy tokens — defaults to false.
  isManager?: boolean;
};

// Portal-facing entitlement shape consumed by the /app dashboard shell. Mapped
// from the richer brain-api response (see getEntitlements). The first four fields
// are the original contract (unchanged consumers keep working); status/addons/
// limits are additive — the catalog round formalized them as FULL keysets
// (every add-on id -> bool, every limit key -> int), so UI gating can read them
// directly instead of waiting for a backend 403.
export type Entitlements = {
  precheck: boolean;
  secretaria: boolean;
  plan: string; // catalog plan id (legacy rows may carry an alias like "brain-completo")
  // PreCheck tier when the clinic owns both products; otherwise null.
  precheckPlan: string | null;
  clinicName: string;
  status: string; // "active" | "trialing" | "past_due" | "unpaid" | "canceled" | "inactive" ("unpaid" = Stripe gave up collecting; brain-api reports it as overdue, shown as "Pagamento pendente")
  secretariaTier: string | null; // "basico" | null (single tier since the 2026-07-22 catalog collapse)
  addons: Record<string, boolean>;
  limits: Record<string, number>;
};

export type MeResponse = {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    // Onboarding & Multi-Professional contract §6 — mirrors the JWT claim.
    professional_id: string | null;
  };
  tenant: { id: string; clinic_name: string } | null;
};

// Demo-request enums mirror the brain-api contract (CONTRACTS.md §4).
export type DemoProfile =
  | "clinica_privada"
  | "medico_autonomo"
  | "secretaria_municipal"
  | "hospital"
  | "outro";
export type DemoProductInterest = "precheck" | "secretaria" | "ambos";
export type DemoSource = "brain" | "secretaria" | "precheck";

export type DemoRequestPayload = {
  name: string;
  email: string;
  clinic?: string | null;
  profile?: DemoProfile | null;
  product_interest?: DemoProductInterest | null;
  message?: string | null;
  source?: DemoSource | null;
};

export type DemoRequestConfirmation = {
  id: string;
  status: string;
  message: string;
};

// Launch-waitlist capture (pre-launch buy gate). `plan_hint` records WHICH
// purchase the blocked click was for — free-form on the backend, sent as the
// catalog ids joined by ",".
export type WaitlistLeadPayload = {
  name: string;
  email: string;
  plan_hint?: string | null;
};

export type WaitlistLeadConfirmation = {
  id: string;
  message: string;
};

// ---------------------------------------------------------------------------
// Config + session storage
// ---------------------------------------------------------------------------

// Base URL for brain-api. Inlined at build time from the env var. Empty in dev
// (set NEXT_PUBLIC_MANAGE_API_BASE_URL to the brain-api origin, e.g.
// http://localhost:8000 locally or the deployed URL in production).
// Strip any trailing slash so `MANAGE_API_BASE + "/auth/token"` can never become
// `//auth/token` (which the API treats as a different, non-existent route).
export const MANAGE_API_BASE = (
  process.env.NEXT_PUBLIC_MANAGE_API_BASE_URL ?? ""
).replace(/\/+$/, "");

// --- Where the session lives, and why it is not a browser store -------------
//
// It used to be `sessionStorage`, key `brain.session`, holding BOTH legs: the
// 30-minute access token and the 14-day refresh token. Any script on the page
// could read that, so a single XSS anywhere in the portal was worth two weeks of
// re-mintable sessions — a far bigger prize than the access token beside it.
//
// Now the two legs live apart:
//   refresh -> `__Host-refresh_token`, HttpOnly, written by brain-api
//              (CONTRACTS §2.1c). This file never sees it, and cannot. That IS
//              the mitigation; everything else here follows from it.
//   access  -> the module variable below. It dies with the page — and the cookie
//              is what brings the session back on the next load.
//
// CONSEQUENCE FOR CALLERS, and the one thing easy to get wrong: after a reload
// `getSession()` starts null even for a signed-in user, because the cookie has
// not been spent yet. A screen that decides anything on mount must await
// `ensureSession()` first. `getSession()` stays synchronous and is still correct
// AFTER that, or anywhere inside a guarded screen.

let activeSession: Session | null = null;
// True once this page load has either been handed a session or asked the cookie
// for one. Keeps a signed-out visitor from re-probing on every mount, and keeps
// a logout from being undone by the next component that mounts.
let sessionProbed = false;
// "Modo médico" (admin doctor-mode) state, in memory for the same reason as the
// session itself — the stash holds the admin's own live access token.
// See enterDoctorMode / exitDoctorMode below and CONTRACTS §11.4.
let adminStash: Session | null = null;
let impersonation: ImpersonationMarker | null = null;

export function saveSession(session: Session): void {
  activeSession = session;
  sessionProbed = true;
}

export function getSession(): Session | null {
  return activeSession;
}

export function clearSession(): void {
  activeSession = null;
  personalAccount = null;
  personalEpoch += 1;
  // A full logout also leaves doctor-mode: drop the marker + the stashed admin
  // session so no impersonation state outlives the session it belonged to.
  adminStash = null;
  impersonation = null;
  // Deliberately left TRUE: the cookie has just been revoked (or was never
  // there), so re-probing would buy nothing but a guaranteed 401 on the next
  // mount — and, worse, a race that could resurrect the screen we just left.
  sessionProbed = true;
}

// Resolve the session for a screen that is deciding something on mount: the one
// already in memory, or one resumed from the refresh cookie. Resolves to null for
// a genuinely signed-out visitor.
//
// NEVER redirects, unlike the 401 path below. Half the screens in this app are
// reachable signed-out (the entry screen, /cadastro, the demo agenda), and for
// them "no session" is a normal answer, not an error.
export function ensureSession(): Promise<Session | null> {
  if (activeSession) return Promise.resolve(activeSession);
  if (typeof window === "undefined" || sessionProbed) return Promise.resolve(null);
  return refreshFromCookie().then((outcome) => {
    // Latch AFTER the attempt, so concurrent mounts share the single-flight
    // request rather than the first one short-circuiting the rest to null.
    sessionProbed = true;
    return outcome.kind === "ok" ? outcome.session : null;
  });
}

// ---------------------------------------------------------------------------
// Low-level fetch
// ---------------------------------------------------------------------------

// Error carrying the HTTP status so callers can branch on it (e.g. the SSO handoff
// distinguishes 403 `precheck_not_entitled` from 409 `precheck_account_not_linked`).
// `.message` is FastAPI's `detail` string (a stable machine code for typed errors), so
// existing callers that only read `.message` keep working.
export class ManageApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ManageApiError";
    this.status = status;
  }
}

// Sent on every request, and required by brain-api on the one route where the
// refresh COOKIE is the credential (CONTRACTS §2.1c). A constant in a header is
// not security theatre here: a cross-site <form>, <img> or navigation cannot set
// a request header at all, and a cross-site fetch() that tries is stopped by the
// CORS preflight. That is what makes a forged /auth/refresh useless.
const CLIENT_HEADER = { "X-Brain-Client": "web" };

async function rawManageFetch(
  path: string,
  opts: RequestInit = {},
  token?: string,
): Promise<Response> {
  return fetch(MANAGE_API_BASE + path, {
    ...opts,
    // The refresh cookie rides on this. Same-origin in production (nginx proxies
    // brain-api under /api on this very origin), so "include" only matters for a
    // local dev build pointed at a separate brain-api host — where it is exactly
    // what makes the cookie work.
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...CLIENT_HEADER,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(opts.headers || {}),
    },
  });
}

async function parseManageResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // FastAPI uses { detail: string } (or a list for 422). Surface a string.
    const detail =
      typeof body?.detail === "string" ? body.detail : res.statusText;
    throw new ManageApiError(res.status, detail);
  }
  // 204 (e.g. /auth/logout) has no body.
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// --- Renewing the session from the refresh cookie (CONTRACTS §2.1a/§2.1c) ---
//
// ONE mechanism, TWO entry points, and they must stay one call:
//
//   ensureSession()  — on mount, when memory is empty after a reload.
//   manageFetch      — when an authenticated call 401s on an expired access token.
//
// Sharing a single-flight is not just deduplication here. brain-api rotates on
// use and treats a SECOND presentation of an already-rotated token as theft: it
// revokes the user's entire refresh family. Two concurrent renewals would spend
// the same cookie twice and log the user out of everything. That failure needs a
// race to appear, so it would never show up in a manual test.
//
// The request carries no body — the cookie is the credential, and this file
// cannot read it (that is the whole point). A rejected renewal (revoked, reused,
// expired, 429) means the revocable leg is dead; a NETWORK failure means nothing
// at all, and must not be mistaken for one, which is why the outcome below is
// three-valued rather than `Session | null`.

type RefreshOutcome =
  | { kind: "ok"; session: Session }
  // The server refused: the refresh leg is gone for good.
  | { kind: "rejected" }
  // We could not ask. Says NOTHING about whether the session is still valid.
  | { kind: "offline" };

let refreshInFlight: Promise<RefreshOutcome> | null = null;
let refreshEpoch = -1;

function redirectToLogin(): void {
  if (typeof window !== "undefined") window.location.assign("/login");
}

// Build a Session from a freshly minted token pair. Every identity field is
// re-derived from the NEW token rather than carried over: an owner can self-bind
// to a professional (or a staff invite be re-issued) mid-session, and a renewal
// is the first chance to notice.
function sessionFromTokenResponse(
  data: TokenResponse,
  fallbackEmail = "",
): Session {
  const claims = decodeJwtPayload(data.access_token);
  return {
    token: data.access_token,
    tenantId: typeof claims?.tenant_id === "string" ? (claims.tenant_id as string) : "",
    // The access token carries no email claim by design (identity, not display
    // data), so it comes off the response. `fallbackEmail` covers the one caller
    // that already knows it: the login form.
    email: data.email ?? fallbackEmail,
    role: typeof claims?.role === "string" ? (claims.role as string) : "",
    refreshable: true,
    accountUserId: typeof claims?.account_sid === "string" && typeof claims?.sub === "string" ? claims.sub : undefined,
    professionalId: readProfessionalIdClaim(claims),
    isOwner: readBoolClaim(claims, "is_owner"),
    isManager: readBoolClaim(claims, "is_manager"),
  };
}

async function performRefresh(): Promise<RefreshOutcome> {
  const previous = activeSession;
  const epoch = personalEpoch;
  if (previous?.accountUserId) {
    try {
      const account = await resumePersonalAccount();
      if (!account || activeSession !== previous) return { kind: "rejected" };
      const data = await personalFetch<TokenResponse>("/auth/account/select", {
        method: "POST", body: JSON.stringify({ user_id: previous.accountUserId }),
      });
      if (activeSession !== previous) return { kind: "rejected" };
      const session = sessionFromTokenResponse(data);
      saveSession(session);
      return { kind: "ok", session };
    } catch (error) {
      return error instanceof ManageApiError && error.status === 401
        ? { kind: "rejected" } : { kind: "offline" };
    }
  }
  let res: Response;
  try {
    res = await rawManageFetch("/auth/refresh", { method: "POST" });
  } catch {
    return { kind: "offline" };
  }
  if (!res.ok) return { kind: "rejected" };
  const session = sessionFromTokenResponse((await res.json()) as TokenResponse);
  if (epoch !== personalEpoch || activeSession !== previous) return { kind: "rejected" };
  saveSession(session);
  return { kind: "ok", session };
}

function refreshFromCookie(): Promise<RefreshOutcome> {
  if (!refreshInFlight || refreshEpoch !== personalEpoch) {
    refreshEpoch = personalEpoch;
    const flight = performRefresh().finally(() => {
      if (refreshInFlight === flight) refreshInFlight = null;
    });
    refreshInFlight = flight;
  }
  return refreshInFlight;
}

// Token-LIFECYCLE endpoints must never trigger a transparent refresh (a failing
// refresh retrying itself would loop). Plain authenticated reads like /auth/me
// are NOT excluded — they benefit from refresh like any other endpoint.
const NO_REFRESH_PATHS = new Set(["/auth/token", "/auth/refresh", "/auth/logout"]);

async function manageFetch<T>(
  path: string,
  opts: RequestInit = {},
  token?: string,
): Promise<T> {
  const res = await rawManageFetch(path, opts, token);
  if (res.status === 401 && token && !NO_REFRESH_PATHS.has(path)) {
    // Only renew for the ACTIVE session's own token — a stale or foreign token
    // isn't ours to rotate. `refreshable === false` is the "Modo médico" doctor
    // session: the cookie belongs to the ADMIN, so renewing here would answer
    // with an admin session under the doctor's identity instead of the plain 401
    // this case is supposed to produce.
    const current = getSession();
    if (current && current.token === token && current.refreshable !== false) {
      const outcome = await refreshFromCookie();
      if (outcome.kind === "ok") {
        return parseManageResponse<T>(
          await rawManageFetch(path, opts, outcome.session.token),
        );
      }
      if (outcome.kind === "rejected" && getSession() === current) {
        // The revocable leg is dead. Clear locally and send them to log in
        // again. An "offline" outcome deliberately falls through instead: a
        // transient outage must not force a logout, and callers already bounce
        // on the original 401.
        clearSession();
        redirectToLogin();
      }
    }
  }
  return parseManageResponse<T>(res);
}

// Decode (without verifying) a JWT payload to read the tenant_id claim. The
// token is verified server-side on every request; this is only used to populate
// the local Session for display/scoping.
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part || typeof atob === "undefined") return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
    return JSON.parse(atob(b64 + pad)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

// §2.1: refresh_token (opaque, revocable) + expires_in (access TTL, seconds) are
// additive fields on the same TokenResponse shape /auth/refresh also returns.
type TokenResponse = {
  user_id?: string;
  access_token: string;
  token_type: string;
  // Still returned by brain-api (CONTRACTS §2.1) but no longer read here: the
  // same token arrives in the HttpOnly `__Host-refresh_token` cookie, which is
  // the only copy this app is allowed to have. Kept in the type so the shape
  // still documents the wire, and so nobody "restores" the field by accident.
  refresh_token?: string;
  expires_in?: number;
  // Additive identity fields. `email` is the one a cookie-resumed session depends
  // on — there was never a login form to read it from, and the access token
  // carries no email claim.
  name?: string;
  email?: string;
  professional_id?: string | null;
};

// MANAGE-API CALL SITE #1 — unified login. POST /auth/token { email, password }.
// Stores and returns the Session (access + refresh pair; access is 30 min, the
// refresh flow in manageFetch keeps the session alive past it).
export async function login(email: string, password: string): Promise<Session> {
  const epoch = ++personalEpoch;
  personalAccount = null;
  const data = await manageFetch<TokenResponse>("/auth/token", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (epoch !== personalEpoch) throw new ManageApiError(401, "session_changed");
  // The response also planted the __Host-refresh_token cookie, so there is no
  // refresh leg to keep here — only the access token and the identity decoded
  // from it. `email` is passed as the fallback for the one moment the client
  // knows it before the server echoes it back.
  const session = sessionFromTokenResponse(data, email);
  saveSession(session);
  return session;
}

export type PersonalAccount = { email: string; name: string };
type PersonalAccountWire = PersonalAccount & { account_token: string };
let personalAccount: PersonalAccountWire | null = null;
let personalEpoch = 0;
let personalResume: Promise<PersonalAccount | null> | null = null;
let personalResumeEpoch = -1;

function personalIdentity(account: PersonalAccountWire): string {
  // Display/continuity check only; the API verifies all proof and permissions.
  const subject = decodeJwtPayload(account.account_token)?.sub;
  return typeof subject === "string" ? `id:${subject}` : `email:${account.email.toLowerCase().trim()}`;
}

// MANAGE-API CALL SITE #12 — personal account proof (opens no clinical context).
export async function loginPersonalAccount(email: string, password: string): Promise<PersonalAccount> {
  const epoch = ++personalEpoch;
  personalAccount = null;
  activeSession = null;
  const wire = await parseManageResponse<PersonalAccountWire>(await rawManageFetch("/auth/account/login", {
    method: "POST", body: JSON.stringify({ email, password }),
  }));
  if (!wire.account_token) throw new ManageApiError(409, "requires_password_change");
  if (epoch !== personalEpoch) throw new ManageApiError(401, "session_changed");
  personalAccount = wire;
  return { email: wire.email, name: wire.name };
}

async function resumePersonalAccount(): Promise<PersonalAccount | null> {
  if (!personalResume || personalResumeEpoch !== personalEpoch) {
    const epoch = personalEpoch;
    const previous = personalAccount;
    personalResumeEpoch = epoch;
    const flight = (async () => {
      const res = await rawManageFetch("/auth/account/resume", { method: "POST" });
      if (res.status === 401) {
        if (epoch === personalEpoch) personalAccount = null;
        return null;
      }
      const wire = await parseManageResponse<PersonalAccountWire>(res);
      if (!wire.account_token || epoch !== personalEpoch) throw new ManageApiError(401, "session_changed");
      if (previous && personalIdentity(previous) !== personalIdentity(wire)) {
        // A different tab may have signed into another account. Do not replay
        // the old person's create/checkout request with that new cookie's proof.
        clearSession();
        throw new ManageApiError(401, "session_changed");
      }
      personalAccount = wire;
      return { email: wire.email, name: wire.name };
    })().finally(() => { if (personalResume === flight) personalResume = null; });
    personalResume = flight;
  }
  return personalResume;
}

// MANAGE-API CALL SITE #13 — resume host-only personal cookie, single flight.
export function ensurePersonalAccount(): Promise<PersonalAccount | null> {
  return personalAccount ? Promise.resolve({ email: personalAccount.email, name: personalAccount.name }) : resumePersonalAccount();
}

async function personalFetch<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const epoch = personalEpoch;
  if (!personalAccount) await ensurePersonalAccount();
  if (!personalAccount || epoch !== personalEpoch) throw new ManageApiError(401, "personal_authentication_required");
  let response = await rawManageFetch(path, opts, personalAccount.account_token);
  if (response.status === 401 && await resumePersonalAccount()) {
    if (epoch !== personalEpoch || !personalAccount) throw new ManageApiError(401, "session_changed");
    response = await rawManageFetch(path, opts, personalAccount.account_token);
  }
  const data = await parseManageResponse<T>(response);
  // Reading the body is asynchronous too: a login/logout can happen after
  // headers arrive but before JSON finishes. Check after the LAST await.
  if (epoch !== personalEpoch) throw new ManageApiError(401, "session_changed");
  return data;
}

function adoptPersonalSession(data: TokenResponse, epoch: number): Session {
  if (epoch !== personalEpoch) throw new ManageApiError(401, "session_changed");
  const session = sessionFromTokenResponse(data);
  saveSession(session);
  return session;
}

export type PersonalClinicInput = {
  operation_id: string; clinic_name: string; whatsapp_phone: string; catalog_ids: string[];
  intake?: { whatsapp_usage: string; prior_api: string; fb_page: string };
  precheck_template_slug?: string;
};
export type PersonalClinic = {
  intent_id: string; operation_id: string; clinic_name: string; whatsapp_phone: string;
  catalog_ids: string[]; status: "pending_payment" | "completed" | "failed"; session: TokenResponse;
};

// MANAGE-API CALL SITE #14 — explicit creation and idempotent retry with the same operation.
export async function createPersonalClinic(input: PersonalClinicInput): Promise<PersonalClinic> {
  const epoch = personalEpoch;
  const clinic = await personalFetch<PersonalClinic>("/auth/account/clinics", { method: "POST", body: JSON.stringify(input) });
  adoptPersonalSession(clinic.session, epoch);
  return clinic;
}
// MANAGE-API CALL SITE #15 — restore the purchase after reload/cancellation; proof is personal.
export async function getPersonalClinic(operation: string): Promise<PersonalClinic> {
  const epoch = personalEpoch;
  const clinic = await personalFetch<PersonalClinic>(`/auth/account/clinics/${encodeURIComponent(operation)}`);
  adoptPersonalSession(clinic.session, epoch);
  return clinic;
}
// MANAGE-API CALL SITE #16 — purchase ONLY the clinic created by the proved account operation.
export function checkoutPersonalClinic(operation: string): Promise<{ checkout_url: string }> {
  return personalFetch(`/auth/account/clinics/${encodeURIComponent(operation)}/checkout`, { method: "POST" });
}

export type PersonalMembership = {
  userId: string | null;
  tenantId: string;
  clinicName: string;
  status: "active" | "pending_invite" | "revoked" | "pending_first_access";
};
type PersonalMembershipWire = {
  user_id: string | null;
  tenant_id: string;
  clinic_name: string;
  status: PersonalMembership["status"];
};

// MANAGE-API CALL SITE #18 — the proved account's clinics; listing opens no clinic.
export async function listPersonalMemberships(): Promise<PersonalMembership[]> {
  const wire = await personalFetch<PersonalMembershipWire[]>("/auth/account/memberships");
  return wire.map((m) => ({
    userId: m.user_id ?? null,
    tenantId: m.tenant_id,
    clinicName: m.clinic_name,
    status: m.status,
  }));
}

// MANAGE-API CALL SITE #17 — same personal selection contract used by the console.
// A clinical URL hint never grants access and never selects a remembered alternative.
export async function selectPersonalClinic(userId: string): Promise<Session> {
  const epoch = personalEpoch;
  const data = await personalFetch<TokenResponse>("/auth/account/select", {
    method: "POST", body: JSON.stringify({ user_id: userId }),
  });
  return adoptPersonalSession(data, epoch);
}

// Reads the optional `professional_id` claim (string UUID or absent/null) from
// decoded JWT claims. Shared by every function that builds a Session from a
// freshly minted access token.
function readProfessionalIdClaim(
  claims: Record<string, unknown> | null,
): string | null {
  return typeof claims?.professional_id === "string"
    ? (claims.professional_id as string)
    : null;
}

// Reads an optional boolean claim (`is_owner` / `is_manager`, role-taxonomy
// contract) from decoded JWT claims. Absent/non-boolean (legacy pre-migration
// tokens never carry these) defaults to false — same idiom as
// readProfessionalIdClaim, shared by every function that builds a Session from
// a freshly minted access token.
function readBoolClaim(
  claims: Record<string, unknown> | null,
  name: string,
): boolean {
  return claims?.[name] === true;
}

// MANAGE-API CALL SITE #5 — explicit logout. POST /auth/logout { refresh_token }
// (always 204 server-side — no token-existence oracle). Best-effort: the LOCAL
// session is cleared unconditionally and first, so a network failure can never
// leave the user "stuck logged in". Also revokes the stashed admin session's
// refresh token when logging out from inside "Modo médico" — otherwise that
// (more privileged) revocable leg would silently outlive the logout.
export async function logout(): Promise<void> {
  clearSession();
  if (typeof window === "undefined") return;
  // No body: the cookie IS the credential, and brain-api both revokes it and
  // expires it in the browser. This used to revoke two tokens — the session's and
  // the admin's stashed one — because "Modo médico" left a second, MORE
  // privileged refresh leg alive. There is only one cookie per origin now, and
  // in doctor mode it is still the admin's, so the single call covers both.
  //
  // Fired unconditionally, even with no session in memory: the point of a logout
  // is that nothing survives it, and a probe that failed offline can leave a live
  // cookie with no session to show for it. The server answers 204 either way (no
  // token-existence oracle).
  await rawManageFetch("/auth/logout", { method: "POST" }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Password reset (public, unauthenticated) — brain-api's NATIVE reset flow
// (2026-08-14). Until now the (SignOut)/esqueci_senha screens called
// lib/api.ts's functions of the same name, which talk to PreCheck's API — so
// a reset silently did nothing for a user that exists only in brain-api. The
// response shape below is deliberately identical to PreCheck's
// MessageResponse ({ detail }), so the screens only had to swap the import.
// None of these ever send a token (unauthenticated), so they naturally never
// hit manageFetch's 401-refresh branch (`token &&` short-circuits first) —
// same as every other public call site in this file (getCheckoutConfig,
// registerSignup, etc.); no NO_REFRESH_PATHS entry needed.
// ---------------------------------------------------------------------------

export type PasswordResetMessage = { detail: string };

// MANAGE-API CALL SITE #9 — password-reset step 1 ("Esqueci a senha"). POST
// /auth/password-reset/request { email }. E-mails a 6-digit code (TASK-056).
// ALWAYS resolves 200 with the same generic detail whether or not the address
// is registered (anti-enumeration).
// Throws ManageApiError 429 when the per-IP auth rate limit is hit.
export async function requestPasswordReset(
  email: string,
): Promise<PasswordResetMessage> {
  return manageFetch<PasswordResetMessage>("/auth/password-reset/request", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

// MANAGE-API CALL SITE #10 — password-reset step 2. POST
// /auth/password-reset/verify-code { email, code }. Burns a correct code and
// returns the single-use token step 3 needs (15 min). Throws ManageApiError 400
// `Código inválido ou expirado` for an unknown e-mail or a wrong/expired/
// exhausted code (same answer on purpose — anti-enumeration).
export async function verifyResetCode(
  email: string,
  code: string,
): Promise<{ reset_token: string }> {
  return manageFetch<{ reset_token: string }>("/auth/password-reset/verify-code", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

// MANAGE-API CALL SITE #11 — password-reset step 3. POST
// /auth/password-reset/confirm { token, new_password }. Consumes the token from
// verifyResetCode — held in lib/password-reset-memory.ts, never in the URL;
// the backend does NOT auto-login afterwards (caller routes to /login).
// Throws ManageApiError 400 for an invalid/expired token, 422 if the password
// isn't 8-72 chars or is missing a letter or a digit.
export async function confirmPasswordReset(
  token: string,
  newPassword: string,
): Promise<PasswordResetMessage> {
  return manageFetch<PasswordResetMessage>("/auth/password-reset/confirm", {
    method: "POST",
    body: JSON.stringify({ token, new_password: newPassword }),
  });
}

// GET /auth/me — authenticated identity (no secrets). Optional helper.
export async function getMe(session: Session): Promise<MeResponse> {
  return manageFetch<MeResponse>("/auth/me", {}, session.token);
}

export type EntitlementResponse = {
  tenant_id: string;
  clinic_name: string;
  products: { precheck: boolean; secretaria: boolean };
  plan: string;
  precheck_plan?: string | null;
  secretaria_tier?: string | null;
  status: string;
  addons: Record<string, unknown>;
  limits: Record<string, unknown>;
  usage: Record<string, unknown>;
};

// Coerce the wire keysets defensively (the catalog guarantees full boolean/int
// keysets, but the UI should never crash on a stale row shape).
function coerceAddons(raw: Record<string, unknown>): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw || {})) out[k] = v === true;
  return out;
}

function coerceLimits(raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw || {}))
    out[k] = typeof v === "number" && Number.isFinite(v) ? v : 0;
  return out;
}

// MANAGE-API CALL SITE #2 — dashboard shell boot(). GET /entitlements (Bearer).
// Maps the brain-api response onto the portal-facing Entitlements shape.
export async function getEntitlements(session: Session): Promise<Entitlements> {
  const data = await manageFetch<EntitlementResponse>(
    "/entitlements",
    {},
    session.token,
  );
  return {
    precheck: data.products.precheck,
    secretaria: data.products.secretaria,
    plan: data.plan,
    precheckPlan: data.precheck_plan ?? null,
    clinicName: data.clinic_name,
    status: data.status,
    secretariaTier: data.secretaria_tier ?? null,
    addons: coerceAddons(data.addons),
    limits: coerceLimits(data.limits),
  };
}

// POST /demo-requests — public "Agendar demo" lead capture.
export async function submitDemoRequest(
  payload: DemoRequestPayload,
): Promise<DemoRequestConfirmation> {
  return manageFetch<DemoRequestConfirmation>("/demo-requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// POST /public/launch-waitlist — "avise-me quando lançar" capture behind the
// pre-launch buy gate (see app/(site)/_lib/launch.ts). Unauthenticated, and
// IDEMPOTENT per email server-side: a visitor who clicks three different plans
// leaves one row, so the caller never has to dedupe or handle a "already on the
// list" conflict — a repeat submission is just another success.
export async function submitLaunchWaitlist(
  payload: WaitlistLeadPayload,
): Promise<WaitlistLeadConfirmation> {
  return manageFetch<WaitlistLeadConfirmation>("/public/launch-waitlist", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// Self-service cold signup (public, unauthenticated) — Stripe-test-mode
// validation pass. A visitor with no Brain account buys a plan straight from
// the marketing site: create a pending signup intent, start a Stripe Checkout
// session for it, poll for the async webhook activation, then exchange the
// one-time onboarding token for a real session. See docs on the
// /checkout/sucesso page for the polling contract.
// ---------------------------------------------------------------------------

// GET /public/checkout-config — unauthenticated config read backing the
// pre-checkout trial disclosure (CheckoutTrialNotice component) and the
// /cadastro add-ons step (AddonsStep). The deployed STRIPE_TRIAL_PERIOD_DAYS
// value and per-add-on availability live ONLY on brain-api; this is the single
// place the frontend learns them, so neither the disclosure copy nor the
// add-ons list can ever hardcode a value that drifts from what's really live.
// `addons` is optional — today's backend only returns `trial_period_days`;
// treat an absent/empty list as "nothing offerable yet", never as an error.
export type CheckoutConfigAddon = { id: string; available: boolean };

export type CheckoutConfig = {
  trial_period_days: number;
  addons?: CheckoutConfigAddon[];
};

function isCheckoutConfigAddon(value: unknown): value is CheckoutConfigAddon {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.available === "boolean";
}

// Resolves the full checkout config, or null on ANY failure (network error,
// non-200 status, or a malformed/missing trial_period_days field). Never
// throws — callers render/skip defensively instead of breaking the funnel.
// Malformed entries inside `addons` are dropped rather than failing the whole
// call — same defensive spirit as coerceAddons/coerceLimits above.
export async function getCheckoutConfig(): Promise<CheckoutConfig | null> {
  try {
    const data = await manageFetch<{ trial_period_days?: unknown; addons?: unknown }>(
      "/public/checkout-config",
    );
    if (
      typeof data.trial_period_days !== "number" ||
      !Number.isFinite(data.trial_period_days)
    ) {
      return null;
    }
    return {
      trial_period_days: data.trial_period_days,
      addons: Array.isArray(data.addons) ? data.addons.filter(isCheckoutConfigAddon) : [],
    };
  } catch {
    return null;
  }
}

// Resolves just the trial length in days — the original, narrower contract this
// function has always had (see CheckoutTrialNotice). Thin wrapper over
// getCheckoutConfig so the two can never drift; behavior is UNCHANGED for
// existing callers/tests (null on any failure, 0 passed through as-is).
export async function getCheckoutTrialDays(): Promise<number | null> {
  const config = await getCheckoutConfig();
  return config ? config.trial_period_days : null;
}

// Onboarding intake — collected by the /cadastro wizard (Feature 0) so brain-api
// can seed a sensible initial onboarding_state/blocker_reason for the tenant
// (services/onboarding.py::provision_tenant_from_intent, contract §8). Optional
// end-to-end: omitting it keeps the old behavior (state starts at `aquecimento`,
// blocker null).
export type SignupIntakeWhatsappUsage =
  | "business_7d_plus"
  | "business_recent"
  | "none";
export type SignupIntakePriorApi = "yes" | "no" | "unknown";
export type SignupIntakeFbPage = "yes_admin" | "yes_unknown_admin" | "no";

export type SignupIntake = {
  whatsapp_usage: SignupIntakeWhatsappUsage;
  prior_api: SignupIntakePriorApi;
  fb_page: SignupIntakeFbPage;
};

export type SignupRegisterPayload = {
  name: string;
  clinic_name: string;
  email: string;
  email_code?: string;
  whatsapp_phone: string;
  // The password the visitor chooses on the FIRST card. Same policy the backend
  // enforces (>= 8 chars, at least one letter and one digit — schemas/signup.py).
  password: string;
  catalog_ids: string[];
  // Especialidade escolhida na vitrine do PreCheck (/comecar). Viaja da vitrine
  // até aqui pela query string e define QUAL dos 30 templates a clínica recebe
  // quando o webhook provisiona. Ausente => brain-api usa "clinica-geral".
  precheck_template_slug?: string;
  // Honeypot: always sent empty by real visitors (the field is visually
  // hidden in the form). A filled value marks the submission as spam server-side.
  website?: string;
};

export type SignupRegisterResult = {
  intentId: string;
  // A REAL session (access + refresh), built exactly like login() builds one — the
  // visitor is registered and logged in the moment the first card is submitted.
  session: Session;
};

export async function requestSignupEmailCode(email: string, website?: string): Promise<void> {
  await manageFetch<{ detail: string }>("/public/signup-email-code", {
    method: "POST",
    body: JSON.stringify({ email, website }),
  });
}

// POST /public/signup-intents — REGISTERS the lead at the first card: brain-api creates
// the tenant + owner user (with this password) + inert entitlement + linked intent, and
// returns a real session. The caller calls saveSession(session) immediately and drives
// checkout with intentId. Throws ManageApiError: 409 `email_already_registered` (route
// the visitor to /login instead) or 422 (weak password / bad catalog_ids selection).
export async function registerSignup(
  payload: SignupRegisterPayload,
): Promise<SignupRegisterResult> {
  const data = await manageFetch<{ intent_id: string; session: TokenResponse }>(
    "/public/signup-intents",
    { method: "POST", body: JSON.stringify(payload) },
  );
  return {
    intentId: data.intent_id,
    // Registration IS a login: brain-api planted the refresh cookie on this very
    // response, so the wizard survives a reload mid-checkout.
    session: sessionFromTokenResponse(data.session, payload.email),
  };
}

// PATCH /public/signup-intents/{intent_id} — updates the catalog (plan + add-on)
// selection on a still-pending signup intent. Unauthenticated, same public flow as
// registerSignup — called by AddonsStep (Task 1a) right before the intent moves to
// checkout. The exact shape of "updated intent summary" isn't pinned down by the
// contract yet, so callers that only care about success/failure can ignore the
// resolved value. Throws ManageApiError: 409 if the intent is no longer pending, or
// a 4xx if the selection is invalid.
export async function updateSignupIntentCatalog(
  intentId: string,
  catalogIds: string[],
): Promise<unknown> {
  return manageFetch<unknown>(`/public/signup-intents/${intentId}`, {
    method: "PATCH",
    body: JSON.stringify({ catalog_ids: catalogIds }),
  });
}

// POST /doctor/onboarding/intake — authenticated (the visitor is logged in from
// registration onward, so the intake rides the session already in hand rather than a
// second public endpoint). Attaches the wizard's eligibility answers to the pending
// signup intent so the Stripe webhook can seed the tenant's initial onboarding state.
// Best-effort server-side (always 204) — callers treat a failure as non-fatal.
export async function attachSignupIntake(
  session: Session,
  intake: SignupIntake,
): Promise<void> {
  await manageFetch<void>(
    "/doctor/onboarding/intake",
    { method: "POST", body: JSON.stringify(intake) },
    session.token,
  );
}

export type PublicCheckoutSessionResult = { checkout_url: string };

// POST /public/checkout-sessions — mints the Stripe Checkout URL for a pending
// signup intent. Throws ManageApiError: 503 `price_not_configured:<id>` (no
// Stripe price configured for the selected catalog id), 502 (Stripe error), or
// 409 (the intent is no longer pending).
export async function createPublicCheckoutSession(
  intentId: string,
): Promise<PublicCheckoutSessionResult> {
  return manageFetch<PublicCheckoutSessionResult>("/public/checkout-sessions", {
    method: "POST",
    body: JSON.stringify({ intent_id: intentId }),
  });
}

export type OnboardingStatus = {
  status: "pending" | "ready" | "failed";
  products: { secretaria: boolean; precheck: boolean } | null;
  // Rotates on EVERY poll — callers must always act on the token from the
  // latest response, never one cached from an earlier poll. Comes back null
  // once it has already been exchanged (single use) or before the tenant is
  // ready.
  onboarding_token: string | null;
};

// GET /public/onboarding-status?session_id=<stripe checkout session id> —
// polled by /checkout/sucesso while the Stripe webhook provisions the tenant
// asynchronously. Never assume "ready" on the first call.
export async function getOnboardingStatus(
  sessionId: string,
): Promise<OnboardingStatus> {
  return manageFetch<OnboardingStatus>(
    `/public/onboarding-status?session_id=${encodeURIComponent(sessionId)}`,
  );
}

// POST /public/courtesy-redemptions — ativa a clínica com um cupom de cortesia,
// sem cartão e sem assinatura no Stripe. Devolve a MESMA forma de OnboardingStatus
// que o polling devolve quando fica pronto (inclusive o token de onboarding), para
// a entrada dali em diante ser idêntica à do caminho pago — mesma troca de token,
// mesmo handoff de SSO.
export async function redeemCourtesyCoupon(
  intentId: string,
  code: string,
): Promise<OnboardingStatus> {
  return manageFetch<OnboardingStatus>("/public/courtesy-redemptions", {
    method: "POST",
    body: JSON.stringify({ intent_id: intentId, code }),
  });
}

// POST /auth/exchange-onboarding-token — trades the one-time onboarding token
// (from the LATEST getOnboardingStatus poll) for a real session, built the
// same way login() builds one (decoded JWT claims + refresh token). Does NOT
// call saveSession() — the caller decides when to persist it, after its own
// routing decision. Throws ManageApiError 401 `invalid_onboarding_token`.
export async function exchangeOnboardingToken(token: string): Promise<Session> {
  const data = await manageFetch<TokenResponse>(
    "/auth/exchange-onboarding-token",
    {
      method: "POST",
      body: JSON.stringify({ token }),
    },
  );
  // The exchange planted the refresh cookie too, so this session is renewable
  // like any other. `email` now comes off the response body — it was read from a
  // JWT claim that brain-api never actually mints, so it was always "".
  return sessionFromTokenResponse(data);
}

// POST /auth/exchange-invite-token — trades a professional-invite token (from
// the `{FRONTEND_BASE_URL}/convite?token=...` link emailed by
// POST /doctor/professionals/invites) for a real session, built the same way
// exchangeOnboardingToken builds one. The invitee has no password yet — the
// caller is expected to follow up with setPassword() before treating the
// session as durable. Does NOT call saveSession(); the caller decides when.
// Throws ManageApiError 401 for an invalid/expired/already-used token.
export async function exchangeInviteToken(token: string): Promise<Session> {
  const data = await manageFetch<TokenResponse>("/auth/exchange-invite-token", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
  // The exchange planted the refresh cookie too, so this session is renewable
  // like any other. `email` now comes off the response body — it was read from a
  // JWT claim that brain-api never actually mints, so it was always "".
  return sessionFromTokenResponse(data);
}

// POST /auth/set-password — sets the real password for a session minted via
// exchangeInviteToken (or any other one-time-token exchange). Bearer-authenticated
// with the session just obtained from the exchange, so the invitee never has to
// log in with a temporary password. Used by the /convite accept flow (Feature D).
export async function setPassword(
  session: Session,
  password: string,
): Promise<void> {
  await manageFetch<void>(
    "/auth/set-password",
    // Backend expects `new_password` (schemas/auth.py SetPasswordIn, extra="forbid").
    { method: "POST", body: JSON.stringify({ new_password: password }) },
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Billing — Stripe checkout + portal (CONTRACTS §13)
//
// IDS ONLY, never prices/features: the brain-api catalog (services/catalog.py,
// CONTRACTS §3.2) is the single commercial source of truth and validates every
// selection server-side (422 on anything unknown/unassignable). These unions just
// give call sites type safety over the same ids.
// ---------------------------------------------------------------------------

// Assignable catalog plan ids (§3.2; "free" is not purchasable — rejected by the
// backend with 422). The old secretaria_ferro/secretaria_bronze_1/secretaria_bronze_2
// tier ladder was collapsed (2026-07-22) into secretaria_basico. Since TASK-115
// secretarIA has a fixed price plus a fee per booked appointment, sold monthly
// (secretaria_basico), yearly (secretaria_anual) or bundled with PreCheck
// (complete_clinic_combo).
// PreCheck itself was split into purchasable tiers — precheck_basic/precheck_advanced
// (2026-08-01), joined by the entry tier precheck_start (2026-09-03). The legacy bare
// "precheck" id is kept here too since brain-api still resolves it server-side (existing
// subscriptions, stale links) even though nothing new should send it.
export type CatalogPlanId =
  | "precheck"
  | "precheck_start"
  | "precheck_basic"
  | "precheck_advanced"
  | "secretaria_basico"
  | "secretaria_anual"
  | "complete_clinic_combo";

// The formalized add-on keyset (§3.2).
export type CatalogAddonId =
  | "reactivation_pack"
  | "verified_identity"
  | "multi_professional"
  | "multi_unit"
  | "ehr"
  | "pix_deposit"
  | "analytics_bi"
  | "analytics_bi_advanced"
  | "human_backup_24_7";

// True when the given catalog ids include a plan that enables the secretarIA
// product — i.e. one that requires WhatsApp Coexistence approval on the
// clinic's number before Stripe billing can start. Mirrors brain-api's
// catalog semantics (services/catalog.py): every "secretaria*" plan id and
// the combo enable secretarIA; a PreCheck-only purchase does not.
// brain-api's trial-cancellation-on-no-approval behavior is scoped the same
// way, so the pre-checkout disclosure (CheckoutTrialNotice) uses this to
// decide whether it applies to a given purchase at all.
export function catalogRequiresWhatsappCoexistence(catalogIds: string[]): boolean {
  return catalogIds.some(
    (id) => id === "complete_clinic_combo" || id.startsWith("secretaria"),
  );
}

// MANAGE-API CALL SITE #6 — Stripe Checkout. POST /billing/checkout (tenant JWT)
// with { plan, addons? } (catalog ids only). Returns the Stripe-hosted Checkout URL
// for a full-page redirect. Throws ManageApiError: 422 unknown/unassignable plan or
// addon, 503 `billing_not_configured` / `price_not_configured:<id>`, 502 Stripe
// failure. Plan-implied addons are silently dropped server-side (a combo already
// charges for them) — sending them is not an error.
export async function createCheckoutSession(
  session: Session,
  plan: CatalogPlanId | string,
  addons?: (CatalogAddonId | string)[],
  // Allowlisted keyword ("console" = come back to the Brain-Message portal after
  // paying). brain-api builds the success URL; the client never sends a URL.
  returnTo?: "console",
): Promise<string> {
  const data = await manageFetch<{ url: string }>(
    "/billing/checkout",
    {
      method: "POST",
      body: JSON.stringify({
        plan,
        ...(addons?.length ? { addons } : {}),
        ...(returnTo ? { return_to: returnTo } : {}),
      }),
    },
    session.token,
  );
  return data.url;
}
// MANAGE-API CALL SITE #7 — Stripe Billing Portal. POST /billing/portal (tenant
// JWT). Returns the portal URL for a full-page redirect. Throws ManageApiError:
// 409 `no_billing_account` (tenant never checked out — route them to checkout
// instead), 503/502 as above.
export async function createPortalSession(session: Session): Promise<string> {
  const data = await manageFetch<{ url: string }>(
    "/billing/portal",
    { method: "POST" },
    session.token,
  );
  return data.url;
}

// POST /billing/privacy-acceptance (tenant JWT) { version } -> 204. Records which
// privacy text the clinic accepted after subscribing (TASK-115); `version` is the
// text's date. The caller must not make entering the portal depend on this call.
export async function acceptPrivacyPolicy(session: Session, version: string): Promise<void> {
  await manageFetch<void>(
    "/billing/privacy-acceptance",
    { method: "POST", body: JSON.stringify({ version }) },
    session.token,
  );
}


// What adding a product costs, from POST /billing/add-product (TASK C). Preview: the exact
// Stripe numbers (`amount_due_now_cents` = charged now, proration; `next_invoice_*` = the next
// renewal). Executed: `amount_due_now_cents` = what the update's invoice collected.
export type AddProductCharge = {
  currency: string;
  amount_due_now_cents: number | null;
  next_invoice_cents: number | null;
  next_invoice_date: string | null;
};

export type AddProductResult = {
  status: "preview" | "added" | "already_present";
  product: string;
  charge: AddProductCharge | null;
  entitlement: EntitlementResponse | null;
  return_query?: string | null;
  quote_token?: string | null;
};

// MANAGE-API CALL SITE #12 — add the OTHER product to the existing subscription.
// POST /billing/add-product (Bearer, manager/owner only). `confirm: false` is a read-only
// preview; `confirm: true` executes and REQUIRES `idempotencyKey` (a UUID generated per attempt;
// reuse it only when the outcome is unknown — network/5xx). Throws ManageApiError with the
// backend's stable `detail` as `.message`: 403 billing_role_required | product_not_launched |
// test_tenant_billing_disabled; 409 no_active_subscription | subscription_past_due |
// subscription_trialing | product_already_active | payment_action_required |
// payment_method_required | add_product_in_progress; 402 payment_failed; 422; 502; 503.
// `return_to` is an allowlisted keyword; brain-api builds `return_query`.
export async function addProductToSubscription(
  session: Session,
  body: {
    product: "precheck" | "secretaria";
    plan?: string;
    addons?: string[];
    confirm: boolean;
    return_to?: "console";
    expected_charge?: AddProductCharge;
    quote_token?: string;
  },
  idempotencyKey?: string,
): Promise<AddProductResult> {
  return manageFetch<AddProductResult>(
    "/billing/add-product",
    {
      method: "POST",
      body: JSON.stringify(body),
      ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    },
    session.token,
  );
}

// Result of the PreCheck SSO handoff: a PreCheck-compatible token + its lifetime (s).
export type PrecheckSsoToken = { token: string; expiresIn: number };

// MANAGE-API CALL SITE #3 — "Abrir PreCheck" handoff. POST /sso/precheck/token (Bearer
// brain JWT). brain-api verifies the tenant owns PreCheck and that the user has a linked
// PreCheck account, then mints a token PreCheck's backend already trusts (shared
// SECRET_KEY). The caller stores it as PreCheck's `precheck_token` (same-origin
// localStorage) and routes to /dashboard — no second login. Throws ManageApiError with
// status 403 (`precheck_not_entitled`) or 409 (`precheck_account_not_linked`).
export async function getPrecheckSsoToken(
  session: Session,
): Promise<PrecheckSsoToken> {
  const data = await manageFetch<{
    token: string;
    token_type: string;
    expires_in: number;
  }>("/sso/precheck/token", { method: "POST" }, session.token);
  return { token: data.token, expiresIn: data.expires_in };
}

// Result of the secretarIA hub handoff: a purpose-scoped hub token + lifetime (s).
export type SecretariaHubToken = { hubToken: string; expiresIn: number };

// MANAGE-API CALL SITE #8 — secretarIA doctor-hub handoff. POST
// /doctor/secretaria/hub-token (Bearer brain JWT). Same shape as the PreCheck SSO
// handoff (#3): brain-api verifies the tenant's secretarIA entitlement LIVE and
// mints a short-lived purpose-scoped token (scope="secretaria_hub", CONTRACTS
// §12.2) that secretarIA's hub introspects back against brain-api. It is NOT a
// user JWT and NOT refreshable via /auth/refresh — on expiry, mint again.
// Throws ManageApiError 403 `secretaria_not_entitled`.
//
// NOTHING IN THIS APP CALLS THIS ANY MORE (2026-09-01). Its only consumer was
// lib/secretaria-hub.ts, deleted along with the secretarIA screens it served;
// the live caller is secretarIA-frontend's own copy of that client. Kept here
// because this file mirrors brain-api's surface endpoint-for-endpoint — do not
// read its presence as evidence that this app still talks to the hub.
export async function getSecretariaHubToken(
  session: Session,
): Promise<SecretariaHubToken> {
  const data = await manageFetch<{
    hub_token: string;
    token_type: string;
    expires_in: number;
  }>("/doctor/secretaria/hub-token", { method: "POST" }, session.token);
  return { hubToken: data.hub_token, expiresIn: data.expires_in };
}

// ---------------------------------------------------------------------------
// Admin "Modo médico" — act as a clinic's doctor (CONTRACTS §11.4)
// ---------------------------------------------------------------------------

// What the doctor portal reads to render its "you are impersonating" banner.
export type ImpersonationMarker = { clinicName: string; adminEmail: string };

type ImpersonationTokenResponse = {
  access_token: string;
  token_type: string;
  tenant_id: string;
  clinic_name: string;
  email: string;
  role: string;
  expires_in: number;
};

// MANAGE-API CALL SITE #4 — admin "Modo médico". POST /admin/impersonate/token (Bearer
// admin JWT). brain-api mints a tenant-scoped DOCTOR token for the configured demo clinic;
// the returned token is shape-identical to that doctor's own login, so the doctor portal +
// PreCheck SSO accept it unchanged. Admin-only (403 otherwise); 404
// (`impersonation_target_unavailable`) when the demo clinic is not seeded/configured.
async function fetchImpersonationDoctor(
  adminSession: Session,
): Promise<{ session: Session; clinicName: string }> {
  const data = await manageFetch<ImpersonationTokenResponse>(
    "/admin/impersonate/token",
    { method: "POST" },
    adminSession.token,
  );
  // Unlike the other Session-building calls above, this response carries its
  // identity fields (tenant_id/email/role) directly rather than requiring the
  // caller to decode them — but is_owner/is_manager are JWT-only claims, so
  // decode the returned access_token the same way login()/doRefresh() do.
  const claims = decodeJwtPayload(data.access_token);
  const session: Session = {
    token: data.access_token,
    tenantId: data.tenant_id,
    email: data.email,
    role: data.role,
    // NOT renewable, and this flag is what keeps it that way. The route mints no
    // refresh leg of its own, so the cookie in this browser is still the ADMIN's:
    // a transparent renewal on the first 401 would answer with an admin session
    // wearing the doctor's identity. Without the flag that swap is silent.
    refreshable: false,
    isOwner: readBoolClaim(claims, "is_owner"),
    isManager: readBoolClaim(claims, "is_manager"),
  };
  return { session, clinicName: data.clinic_name };
}

// Enter "Modo médico": mint the doctor session, STASH the admin session first (so a failure
// before this point leaves the admin intact), swap the doctor session into `brain.session`,
// and record the banner marker. The caller routes to /doctor/perfil on success. Throws
// ManageApiError (401 admin session expired, 403 not admin, 404 demo clinic unavailable) for
// the caller to surface inline.
export async function enterDoctorMode(adminSession: Session): Promise<void> {
  const { session, clinicName } = await fetchImpersonationDoctor(adminSession);
  if (typeof window === "undefined") return;
  adminStash = adminSession;
  saveSession(session);
  impersonation = { clinicName, adminEmail: adminSession.email };
}

// The active impersonation, or null.
//
// BEHAVIOUR CHANGE (2026-08-31): doctor mode no longer survives a page reload.
// The stash held the admin's live access token, which is exactly what stopped
// being written to a browser store — and the alternative is worse than the
// inconvenience: after a reload the refresh cookie resumes the ADMIN's session
// while a persisted marker would still claim "you are the doctor", i.e. the UI
// lying about who it is acting as. A reload now simply lands back on the admin,
// and "Modo médico" is one click away again.
export function getImpersonation(): ImpersonationMarker | null {
  return impersonation;
}

// Leave "Modo médico": restore the stashed admin session and clear the doctor session +
// marker. Returns true if an admin session was restored (caller routes to /admin/dashboard);
// false if there was nothing to restore (caller falls back to /login).
export function exitDoctorMode(): boolean {
  if (typeof window === "undefined") return false;
  const admin = adminStash;
  impersonation = null;
  adminStash = null;
  if (!admin) {
    clearSession();
    return false;
  }
  saveSession(admin);
  return true;
}

// ---------------------------------------------------------------------------
// Admin API (role=admin) — RBAC task Part 3B
//
// Every call sends the admin's Bearer token; brain-api re-checks the `admin` role
// server-side (router-level require_role("admin")). Tenant ids here are RESOURCE path
// params on admin (cross-tenant) routes — never a scoping bypass.
// ---------------------------------------------------------------------------

// Uniform paginated envelope returned by every admin list endpoint.
export type Page<T> = {
  items: T[];
  total: number;
  skip: number;
  limit: number;
};

export type AdminTenant = {
  id: string;
  clinic_name: string;
  created_at: string;
  plan: string;
  status: string;
  precheck_enabled: boolean;
  secretaria_enabled: boolean;
  users_count: number;
  // true only for clinics created by POST /admin/tenants (no Stripe, billing 403s).
  // Optional so the table still renders against a brain-api without migration 0025.
  is_test?: boolean;
};

export type EntitlementAdmin = {
  tenant_id: string;
  precheck_enabled: boolean;
  secretaria_enabled: boolean;
  plan: string;
  status: string;
  addons: Record<string, unknown>;
  limits: Record<string, unknown>;
  usage: Record<string, unknown>;
  period_start: string | null;
  period_end: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  updated_at: string | null;
};

export type AdminTenantDetail = {
  id: string;
  clinic_name: string;
  created_at: string;
  updated_at: string;
  users_count: number;
  entitlements: EntitlementAdmin;
  is_test?: boolean;
};

// POST /admin/tenants — admin-created TEST clinic, no Stripe (brain-api
// docs/CHECKPOINT_admin_test_tenant.md). Flat product flags, not a list; the body is
// extra="forbid" server-side, so send only these six fields. TEMPORARY: removed
// before the real launch together with the backend route.
export type AdminTenantCreate = {
  clinic_name: string;
  email: string;
  name: string;
  password: string;
  precheck: boolean;
  secretaria: boolean;
};

export type AdminTenantCreated = {
  tenant_id: string;
  clinic_name: string;
  is_test: boolean;
  entitlements: EntitlementAdmin;
  owner: AdminUser;
};

// Partial entitlement update — only the fields present are applied server-side.
export type EntitlementPatch = {
  precheck_enabled?: boolean;
  secretaria_enabled?: boolean;
  plan?: string;
  status?: string;
  addons?: Record<string, unknown>;
  limits?: Record<string, unknown>;
};

export type AdminUser = {
  id: string;
  tenant_id: string | null;
  clinic_name: string | null; // null => "Platform Admin"
  email: string;
  name: string;
  role: string;
  created_at: string;
  // Role-taxonomy contract: "also a manager" (a doctor row with manager powers)
  // and "is the clinic owner". Both optional — absent on legacy rows until the
  // backfill migration runs.
  is_manager?: boolean;
  is_owner?: boolean;
};

export type AdminUserCreate = {
  email: string;
  name: string;
  password: string;
  role: Role;
  tenant_id?: string | null; // required for tenant roles; omitted for admin
  // Only meaningful for role="doctor" (grants manager powers on top of the
  // normal doctor access); omitted for role="manager"|"admin".
  is_manager?: boolean;
};

export type AdminDemoRequest = {
  id: string;
  name: string;
  email: string;
  clinic: string | null;
  profile: string | null;
  product_interest: string | null;
  message: string | null;
  source: string | null;
  status: string;
  created_at: string;
};

export type DemoRequestStatus = "contacted" | "converted" | "dismissed";

// Build a `?skip=&limit=` query string for the paginated list endpoints.
function pageQuery(skip: number, limit: number): string {
  return `?skip=${skip}&limit=${limit}`;
}

export function adminListTenants(
  session: Session,
  skip = 0,
  limit = 50,
): Promise<Page<AdminTenant>> {
  return manageFetch<Page<AdminTenant>>(
    "/admin/tenants" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

export function adminGetTenant(
  session: Session,
  tenantId: string,
): Promise<AdminTenantDetail> {
  return manageFetch<AdminTenantDetail>(
    `/admin/tenants/${tenantId}`,
    {},
    session.token,
  );
}

// Result of DELETE /admin/tenants/{id}: brain-owned rows removed per table, plus the
// cross-DB secretaria leg status (deleted | absent | kept_has_data |
// skipped_unconfigured | failed). A non-"deleted" secretaria status never means the
// brain deletion failed — that already committed. See brain-api schemas/admin.py.
export type AdminTenantDeleteResult = {
  tenant_id: string;
  deleted: Record<string, number>;
  secretaria: { status: string };
};

// POST /admin/tenants — TEST clinic, active with the chosen products, no Stripe.
// Throws ManageApiError 409 (email taken, nothing created) or 422 (invalid body).
export function adminCreateTenant(
  session: Session,
  payload: AdminTenantCreate,
): Promise<AdminTenantCreated> {
  return manageFetch<AdminTenantCreated>(
    "/admin/tenants",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}

// DELETE /admin/tenants/{id} — IRREVERSIBLE. Deletes the clinic and everything brain-api
// owns for it (users, entitlements, usage, PreCheck links, signup records, refresh
// tokens; LGPD audit rows survive), then best-effort deletes its row in secretaria's DB.
// Throws ManageApiError 404 if the tenant no longer exists.
export function adminDeleteTenant(
  session: Session,
  tenantId: string,
): Promise<AdminTenantDeleteResult> {
  return manageFetch<AdminTenantDeleteResult>(
    `/admin/tenants/${tenantId}`,
    { method: "DELETE" },
    session.token,
  );
}

export function adminGetEntitlements(
  session: Session,
  tenantId: string,
): Promise<EntitlementAdmin> {
  return manageFetch<EntitlementAdmin>(
    `/admin/tenants/${tenantId}/entitlements`,
    {},
    session.token,
  );
}

export function adminPatchEntitlements(
  session: Session,
  tenantId: string,
  patch: EntitlementPatch,
): Promise<EntitlementAdmin> {
  return manageFetch<EntitlementAdmin>(
    `/admin/tenants/${tenantId}/entitlements`,
    { method: "PATCH", body: JSON.stringify(patch) },
    session.token,
  );
}

// GET/PUT /admin/tenants/{id}/professional-capacity (TASK-063, brain-api
// docs/CHECKPOINT_admin_professional_capacity.md). How many professionals the clinic
// may keep active — the cap the secretarIA checks on every invite. `active_professionals`
// is read live from the secretarIA; null means "could not read", never zero.
export type CapacityBlockedReason = "stripe_managed" | "secretaria_disabled";

export type ProfessionalCapacity = {
  tenant_id: string;
  max_professionals: number;
  multi_professional: boolean;
  active_professionals: number | null;
  editable: boolean;
  blocked_reason: CapacityBlockedReason | null;
  max_allowed: number;
};

export function adminGetProfessionalCapacity(
  session: Session,
  tenantId: string,
): Promise<ProfessionalCapacity> {
  return manageFetch<ProfessionalCapacity>(
    `/admin/tenants/${tenantId}/professional-capacity`,
    {},
    session.token,
  );
}

// The body is closed server-side (extra="forbid"): send ONLY max_professionals.
// Throws ManageApiError 409 with detail stripe_managed | secretaria_disabled |
// below_active_professionals, or 422 for an out-of-range value.
export function adminSetProfessionalCapacity(
  session: Session,
  tenantId: string,
  maxProfessionals: number,
): Promise<ProfessionalCapacity> {
  return manageFetch<ProfessionalCapacity>(
    `/admin/tenants/${tenantId}/professional-capacity`,
    { method: "PUT", body: JSON.stringify({ max_professionals: maxProfessionals }) },
    session.token,
  );
}

// GET/PATCH /admin/tenants/{id}/contact-email (brain-api; the value is stored by the
// secretarIA). The clinic's operational e-mail: where it receives new-booking, payment
// and handoff alerts. `contact_email` null means none registered.
// Errors (ManageApiError.message = backend detail): 404 secretaria_tenant_not_found
// (clinic has no secretarIA record, e.g. PreCheck-only) | 404 "Tenant not found" |
// 422 invalid_contact_email | 502 secretaria_unavailable.
export type TenantContactEmail = {
  tenant_id: string;
  contact_email: string | null;
};

export function getTenantContactEmail(
  session: Session,
  tenantId: string,
): Promise<TenantContactEmail> {
  return manageFetch<TenantContactEmail>(
    `/admin/tenants/${tenantId}/contact-email`,
    {},
    session.token,
  );
}

// The body is exactly { contact_email }; null clears the stored e-mail.
export function patchTenantContactEmail(
  session: Session,
  tenantId: string,
  contactEmail: string | null,
): Promise<TenantContactEmail> {
  return manageFetch<TenantContactEmail>(
    `/admin/tenants/${tenantId}/contact-email`,
    { method: "PATCH", body: JSON.stringify({ contact_email: contactEmail }) },
    session.token,
  );
}

export function adminListUsers(
  session: Session,
  skip = 0,
  limit = 50,
): Promise<Page<AdminUser>> {
  return manageFetch<Page<AdminUser>>(
    "/admin/users" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

export function adminCreateUser(
  session: Session,
  payload: AdminUserCreate,
): Promise<AdminUser> {
  return manageFetch<AdminUser>(
    "/admin/users",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}

export function adminListDemoRequests(
  session: Session,
  skip = 0,
  limit = 50,
): Promise<Page<AdminDemoRequest>> {
  return manageFetch<Page<AdminDemoRequest>>(
    "/admin/demo_requests" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

export function adminPatchDemoRequest(
  session: Session,
  id: string,
  status: DemoRequestStatus,
): Promise<AdminDemoRequest> {
  return manageFetch<AdminDemoRequest>(
    `/admin/demo_requests/${id}`,
    { method: "PATCH", body: JSON.stringify({ status }) },
    session.token,
  );
}

// Inbound leads: people who confirmed their e-mail at signup, whether or not they
// finished paying. Personal data (LGPD): never log a row.
export type InboundLeadStage = "verified" | "checkout_started" | "subscribed" | "paid" | "lost";
export type InboundContactStatus = "new" | "contacted" | "converted" | "dismissed";

export type AdminInboundLead = {
  id: string;
  email: string;
  name: string;
  clinic_name: string;
  phone: string;
  catalog_ids: string[];
  tenant_id: string | null;
  stage: InboundLeadStage;
  created_at: string;
  last_activity_at: string;
  subscribed_at: string | null;
  first_paid_at: string | null;
  consent_at: string | null;
  consent_version: string | null;
  contact_status: InboundContactStatus;
  abandoned: boolean;
};

export function adminListInboundLeads(
  session: Session,
  filters: { stage?: InboundLeadStage; abandoned?: boolean; skip?: number; limit?: number },
): Promise<Page<AdminInboundLead>> {
  return manageFetch<Page<AdminInboundLead>>(
    "/admin/inbound-leads" + inboundLeadsQuery(filters),
    {},
    session.token,
  );
}

// The body is closed server-side: send ONLY contact_status.
export function adminPatchInboundLead(
  session: Session,
  id: string,
  contactStatus: InboundContactStatus,
): Promise<AdminInboundLead> {
  return manageFetch<AdminInboundLead>(
    `/admin/inbound-leads/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ contact_status: contactStatus }) },
    session.token,
  );
}

// IRREVERSIBLE: removes ONLY the lead row (204, no body). An account or clinic the
// person created stays and is erased separately (SPEC §10.6).
export function adminDeleteInboundLead(session: Session, id: string): Promise<void> {
  return manageFetch<void>(
    `/admin/inbound-leads/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Admin anamneses (role=admin) — cross-tenant PreCheck pre-consultation summaries.
// Unlike the doctor-scoped /doctor/anamneses (below), these routes see every clinic's
// records; brain-api derives NOTHING from the JWT here except the admin role check
// itself — tenant_id/clinic_id come back on each row instead. Degrades to a `stub`
// envelope when brain-api has no PreCheck upstream configured (same convention as
// AnamnesisList/AnamnesisDetail).
// ---------------------------------------------------------------------------

// One anamnesis row (list) — cross-tenant, so it carries tenant_id/clinic_id the
// doctor-scoped Anamnesis type doesn't need. `tenant_id` is nullable: a PreCheck
// record can outlive/precede its brain tenant link.
export type AdminAnamnesis = {
  id: number;
  tenant_id: string | null;
  clinic_id: number;
  patient_name: string;
  created_at: string;
  status: string;
  summary_preview: string;
};

export type AdminAnamnesisList = {
  items: AdminAnamnesis[];
  total: number;
  skip: number;
  limit: number;
  stub?: boolean; // true when brain-api has no PreCheck upstream configured
};

export type AdminAnamnesisDetail = {
  id: number;
  tenant_id: string | null;
  clinic_id: number;
  patient_name: string;
  created_at: string;
  updated_at: string;
  status: string;
  ai_summary: string;
  final_summary: string | null;
  structured_data: Record<string, unknown>;
};

// GET /admin/anamneses — every clinic's PreCheck records, paginated.
export function adminListAnamneses(
  session: Session,
  skip = 0,
  limit = 50,
): Promise<AdminAnamnesisList> {
  return manageFetch<AdminAnamnesisList>(
    "/admin/anamneses" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

// GET /admin/anamneses/{id} — full record (no tenant scoping — admin sees any clinic's).
export function adminGetAnamnesis(
  session: Session,
  id: number,
): Promise<AdminAnamnesisDetail> {
  return manageFetch<AdminAnamnesisDetail>(
    `/admin/anamneses/${id}`,
    {},
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Admin metrics (role=admin) — platform-wide PreCheck usage/quality dashboard,
// ported from PreCheck's own /metrics screen. `all=true` spans every clinic since
// PreCheck went live; otherwise `days` bounds a trailing window (default 30).
// Every count field is optional-safe (a partial upstream response should degrade,
// not crash the dashboard) except the ones brain-api's contract guarantees.
// ---------------------------------------------------------------------------

export type AdminMetricsTotals = {
  summaries: number;
  patients: number;
  draft: number;
  approved: number;
  rejected: number;
};

export type AdminMetricsDoctor = {
  doctor_id: number | string;
  name: string;
  approved: number;
  rejected: number;
  total: number;
};

export type AdminMetricsSatisfaction = {
  responses: number;
  unscored: number;
  average: number | null;
  distribution: Record<string, number>; // keys "1".."5"
};

export type AdminMetricsTimelinePoint = {
  day: string; // ISO date (yyyy-mm-dd)
  total: number;
};

export type AdminMetricsClinic = {
  clinic_id: number;
  name: string;
  summaries: number;
  satisfaction_average: number | null;
  satisfaction_responses: number;
};

export type AdminMetrics = {
  period_days: number | null;
  clinic_id: number | null;
  clinic_name: string | null;
  totals: AdminMetricsTotals;
  per_doctor: AdminMetricsDoctor[];
  unattributed_reviews: number;
  satisfaction: AdminMetricsSatisfaction;
  timeline: AdminMetricsTimelinePoint[];
  avg_hours_to_review: number | null;
  per_clinic: AdminMetricsClinic[] | null;
  stub?: boolean; // true when brain-api has no PreCheck upstream configured
};

// GET /admin/metrics?days=&all= — `opts.all` spans the whole history (omits `days`
// entirely); otherwise sends `days` (default 30). Mutually exclusive on the wire,
// matching the PreCheck source screen's own PeriodKey semantics.
export function adminGetMetrics(
  session: Session,
  opts: { days?: number; all?: boolean } = {},
): Promise<AdminMetrics> {
  const query = opts.all ? "?all=true" : `?days=${opts.days ?? 30}`;
  return manageFetch<AdminMetrics>("/admin/metrics" + query, {}, session.token);
}

// ---------------------------------------------------------------------------
// Doctor API (role=doctor|manager) — RBAC task Part 3C
//
// The tenant is ALWAYS derived server-side from the JWT — these calls never send a
// tenant_id. Anamneses are proxied by brain-api to PreCheck.
// ---------------------------------------------------------------------------

export type DoctorMe = {
  user: { id: string; email: string; name: string; role: string };
  tenant: { id: string; clinic_name: string };
  entitlements: EntitlementResponse;
};

// One anamnesis row (list). `summary_preview` is a 120-char teaser — no full PHI.
export type Anamnesis = {
  id: number;
  patient_name: string;
  created_at: string;
  status: string;
  summary_preview: string;
};

export type AnamnesisList = {
  items: Anamnesis[];
  total: number;
  skip: number;
  limit: number;
  stub?: boolean; // true when brain-api has no PreCheck upstream configured
};

export type AnamnesisDetail = {
  id: number;
  patient_name: string;
  created_at: string;
  updated_at: string;
  status: string;
  ai_summary: string;
  final_summary: string | null;
  structured_data: Record<string, unknown>;
};

export function getDoctorMe(session: Session): Promise<DoctorMe> {
  return manageFetch<DoctorMe>("/doctor/me", {}, session.token);
}

// Body of PATCH /doctor/me — the ONLY self-editable field today. brain-api's schema is
// `extra="forbid"` (DoctorMeUpdateIn): sending anything else (email/role/tenant_id/
// password) is rejected 422 by the backend itself, so this type deliberately carries
// nothing more than what's actually editable ("Meu Perfil", CONTRACTS.md §12).
export type DoctorMeUpdatePayload = {
  name: string;
};

// PATCH /doctor/me — self-edit the caller's OWN low-risk profile fields (Bearer). Returns
// the refreshed DoctorMe (same shape as getDoctorMe), so callers can swap it straight into
// state instead of refetching. Throws ManageApiError 422 for a blank/too-long name.
export function updateDoctorMe(
  session: Session,
  payload: DoctorMeUpdatePayload,
): Promise<DoctorMe> {
  return manageFetch<DoctorMe>(
    "/doctor/me",
    { method: "PATCH", body: JSON.stringify(payload) },
    session.token,
  );
}

export function listAnamneses(
  session: Session,
  skip = 0,
  limit = 50,
): Promise<AnamnesisList> {
  return manageFetch<AnamnesisList>(
    "/doctor/anamneses" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

export function getAnamnesis(
  session: Session,
  id: number,
): Promise<AnamnesisDetail> {
  return manageFetch<AnamnesisDetail>(
    `/doctor/anamneses/${id}`,
    {},
    session.token,
  );
}

// One appointment row (list) — lean projection from secretaria (no Google/internal
// ids, see secretaria's InternalAppointment). `patient_id`/`phone` are both null for a
// doctor-hub schedule BLOCK (no patient attached); a block is also always
// `appointment_type === "Bloqueado"`. Callers exclude blocks from any consultas
// list/count (see the /app dashboard SecretariaPanel).
export type DoctorAppointment = {
  id: string;
  patient_id: string | null;
  appointment_type: string | null;
  start_at: string | null;
  end_at: string | null;
  // Loosely typed (like Anamnesis.status below) rather than a literal union: today's
  // values are scheduled|cancelled|rescheduled|confirmed|attended|no_show, but callers
  // must not hard-crash if the backend ever adds one before the frontend redeploys.
  status: string;
  phone: string | null;
};

export type DoctorAppointmentList = {
  data: DoctorAppointment[];
  // true when brain-api's secretaria mesh is unconfigured locally — `data` is always
  // [] in that case (secretaria_internal.py::_empty_page). Never surfaced as an error;
  // callers treat an empty `data` the same whether or not this flag is set.
  stub?: boolean;
};

// GET /doctor/appointments — the tenant's appointments (brain-api -> secretaria
// `/internal/tenants/{tenant_id}/appointments`, scoped server-side to the caller's own
// tenant_id). Degrades to an empty `{ data: [] }` page when the secretaria mesh is
// unconfigured (never a 500); a genuinely failing upstream (key mismatch, network
// error, secretaria 5xx) surfaces as ManageApiError 502.
export function listDoctorAppointments(
  session: Session,
  skip = 0,
  limit = 100,
): Promise<DoctorAppointmentList> {
  return manageFetch<DoctorAppointmentList>(
    "/doctor/appointments" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

// One patient row (list) — `wa_id` is the patient's WhatsApp id (== their phone,
// E.164-ish digits), the only contact handle secretaria stores; `name` can be null
// (never collected yet). Appointment rows carry no name of their own — join on `id`.
export type DoctorPatient = {
  id: string;
  name: string | null;
  wa_id: string;
  created_at: string;
};

export type DoctorPatientList = {
  data: DoctorPatient[];
  stub?: boolean; // see DoctorAppointmentList
};

// GET /doctor/patients — the tenant's patients (same brain-api -> secretaria
// `/internal` path, and the same degrade/error semantics, as listDoctorAppointments).
export function listDoctorPatients(
  session: Session,
  skip = 0,
  limit = 100,
): Promise<DoctorPatientList> {
  return manageFetch<DoctorPatientList>(
    "/doctor/patients" + pageQuery(skip, limit),
    {},
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Doctor onboarding API (role=doctor|manager) — Onboarding &
// Multi-Professional contract §7. Drives the /app/onboarding eligibility
// screen (Feature 2) and the compact banner on the secretarIA Configuracao screen.
// ---------------------------------------------------------------------------

export type OnboardingState =
  | "pending"
  | "aquecimento"
  | "aguardando_elegibilidade"
  | "aguardando_acao_manual"
  | "conectado"
  | "ativo";

export type OnboardingBlockerReason =
  | "atividade_insuficiente"
  | "numero_em_outro_bsp"
  | "sem_acesso_admin_waba"
  | "sem_pagina_facebook"
  | "outro";

export type OnboardingConfigStatus =
  | "incompleta"
  | "configurado_aguardando_numero"
  | "completa";

export type OnboardingLastAttempt = {
  attempt_id: string;
  result: "pass" | "fail";
  blocker_reason: OnboardingBlockerReason | null;
  error_code: string | null;
  created_at: string;
};

export type EmbeddedSignupConfig = {
  configured: boolean;
  app_id: string | null;
  config_id: string | null;
  // Non-empty when the backend can offer the "I already use this number in the
  // WhatsApp Business app" (Coexistence) path alongside the default "new number"
  // path — passed straight through to FB.login's `extras.featureType`. Empty/null
  // means only the default flow is available (today's single-button behavior).
  coexistence_feature_type: string | null;
};

export type DoctorOnboarding = {
  onboarding_state: OnboardingState;
  blocker_reason: OnboardingBlockerReason | null;
  config_status: OnboardingConfigStatus;
  connected: boolean;
  mode_resolved: boolean;
  secretaria_provisioned: boolean;
  next_retry_at: string | null;
  retry_paused: boolean;
  config_reminder_paused: boolean;
  last_attempt: OnboardingLastAttempt | null;
  embedded_signup: EmbeddedSignupConfig;
};

// GET /doctor/onboarding — current onboarding state + Embedded Signup config.
// Side effects on the backend are fail-soft (lazy provisioning retry, config
// pull, ativo-transition check) — this call is safe to poll/refetch freely.
export function getDoctorOnboarding(session: Session): Promise<DoctorOnboarding> {
  return manageFetch<DoctorOnboarding>("/doctor/onboarding", {}, session.token);
}

export type OnboardingAttemptPayload = {
  attempt_id: string; // client-generated via crypto.randomUUID() — idempotency key
  result: "pass" | "fail";
  code?: string | null;
  phone_number_id?: string | null;
  waba_id?: string | null;
  error_code?: string | null;
};

export type OnboardingAttemptResult = {
  attempt_id: string;
  replayed: boolean;
  onboarding_state: OnboardingState;
  blocker_reason: OnboardingBlockerReason | null;
};

// POST /doctor/onboarding/attempts — reports the outcome of one "Tentar ativar
// agora" Embedded Signup round-trip (Meta JS SDK FB.login response). Idempotent
// on attempt_id: a replayed attempt_id returns the same result without a second
// state transition, so a flaky network retry can never double-apply.
export function postOnboardingAttempt(
  session: Session,
  payload: OnboardingAttemptPayload,
): Promise<OnboardingAttemptResult> {
  return manageFetch<OnboardingAttemptResult>(
    "/doctor/onboarding/attempts",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}

// POST /doctor/onboarding/resolve-blocker — the "Já resolvi" button for manual-
// action blockers (numero_em_outro_bsp / sem_acesso_admin_waba /
// sem_pagina_facebook / outro). Re-enters `aquecimento` and clears blocker_reason.
export function resolveOnboardingBlocker(
  session: Session,
): Promise<Pick<DoctorOnboarding, "onboarding_state" | "blocker_reason">> {
  return manageFetch<Pick<DoctorOnboarding, "onboarding_state" | "blocker_reason">>(
    "/doctor/onboarding/resolve-blocker",
    { method: "POST" },
    session.token,
  );
}

export type OnboardingPausePayload = {
  retries?: boolean | null;
  config_reminders?: boolean | null;
};

// POST /doctor/onboarding/pause — owner-only kill switches for the retry-nudge
// and config-reminder email crons (`true` = paused). Omitted fields are left
// unchanged server-side. Callers should refetch getDoctorOnboarding() after
// this to pick up the authoritative retry_paused/config_reminder_paused state.
export function pauseOnboarding(
  session: Session,
  payload: OnboardingPausePayload,
): Promise<unknown> {
  return manageFetch<unknown>(
    "/doctor/onboarding/pause",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Activation test window (role=doctor|manager) — the billing-side
// counterpart to the onboarding state above. A subscription's first Stripe cycle
// is a "test window": nothing is charged until Meta approves WhatsApp
// Coexistence, and the subscription auto-cancels if that approval doesn't land
// before the deadline (see CheckoutTrialNotice for the pre-checkout disclosure of
// this same window). Drives the /app/reativar screen (Task 2).
// ---------------------------------------------------------------------------

export type TestWindow = {
  // False for a plan that never carries the WhatsApp Coexistence promise (e.g.
  // PreCheck-only) — /app/reativar renders a "doesn't apply" state.
  applicable: boolean;
  days_total: number;
  started_at: string | null;
  deadline_at: string | null;
  onboarding_state: string;
  connected_at: string | null;
  expired: boolean;
  notified: boolean;
  subscription_status: string | null;
  // Whether POST .../restart is currently expected to succeed. The backend is
  // still the authority — a restart attempt can still 409 regardless of this flag.
  can_restart: boolean;
};

// GET /doctor/onboarding/test-window — current state of the tenant's activation
// test window. Side-effect free; safe to poll/refetch freely (mirrors
// getDoctorOnboarding above).
export function getTestWindow(session: Session): Promise<TestWindow> {
  return manageFetch<TestWindow>("/doctor/onboarding/test-window", {}, session.token);
}

export type RestartTestWindowResult = {
  restarted: true;
  deadline_at: string;
  // False means no card is on file — the caller should point the tenant at
  // /app/billing so the eventual (post-approval) charge doesn't fail.
  payment_method_present: boolean;
};

// POST /doctor/onboarding/test-window/restart — starts a fresh test window (new
// deadline) after the previous one expired unapproved. Throws ManageApiError 409
// with `.message` one of `test_window_not_applicable` | `already_connected` |
// `checkout_required` — the last one means the subscription needs a new Stripe
// Checkout before it can carry a test window again.
export function restartTestWindow(session: Session): Promise<RestartTestWindowResult> {
  return manageFetch<RestartTestWindowResult>(
    "/doctor/onboarding/test-window/restart",
    { method: "POST" },
    session.token,
  );
}

// ---------------------------------------------------------------------------
// PreCheck billing (role=doctor|manager) — quota usage, one-off
// "avulso" top-ups (priced per pré-consulta, quantity chosen here), and the
// precheck_basic -> precheck_advanced upgrade.
// Surfaced as a "Pré-consultas (PreCheck)" sub-block on /app/billing, shown
// only for a tenant whose plan is a PreCheck plan (usage.precheck_enabled).
// ---------------------------------------------------------------------------

export type PrecheckBillingUsage = {
  plan: string;
  plan_name: string;
  precheck_enabled: boolean;
  enforced: boolean;
  quota: number;
  used: number;
  remaining: number;
  topup_credits: number;
  topup_expires_at: string | null;
  window_start: string | null;
  window_end: string | null;
  spend: {
    topup_cents: number;
    topup_count: number;
    currency: string;
  };
};

// GET /billing/precheck/usage (Bearer) — always 200 per contract, but resolves
// null on ANY failure (network error, non-200, malformed body) instead of
// throwing — mirrors getCheckoutConfig's "optional fetch resolves null" idiom,
// so a hiccup here can never break the rest of /app/billing (the plan/status,
// módulos ativos and limites blocks render independently of this call).
export async function getPrecheckBillingUsage(
  session: Session,
): Promise<PrecheckBillingUsage | null> {
  try {
    return await manageFetch<PrecheckBillingUsage>(
      "/billing/precheck/usage",
      {},
      session.token,
    );
  } catch {
    return null;
  }
}

// POST /billing/precheck/topup (Bearer) { quantity } — mints a Stripe Checkout
// URL for `quantity` avulso pré-consultas, for a full-page redirect (same shape
// as createCheckoutSession/createPortalSession above). The top-up price is per
// unit, so this quantity is what Stripe charges for and what the webhook grants;
// Checkout carries no adjustable_quantity, so it is decided HERE and never
// re-asked on Stripe's page. Throws ManageApiError: 503 billing unconfigured,
// 409 when the tenant's plan isn't a PreCheck plan, 422
// `quantity_below_minimum` / `quantity_above_maximum` (the server bounds are the
// enforcement point — the input's own minimum is convenience only).
export async function createPrecheckTopupSession(
  session: Session,
  quantity: number,
): Promise<string> {
  const data = await manageFetch<{ url: string }>(
    "/billing/precheck/topup",
    { method: "POST", body: JSON.stringify({ quantity }) },
    session.token,
  );
  return data.url;
}

// Os ids das FAIXAS do PreCheck — o conjunto que POST /billing/precheck/upgrade
// aceita como destino (brain-api `catalog.PRECHECK_TIER_PLAN_IDS`). Subconjunto
// nomeado de CatalogPlanId, e não ele inteiro: o combo é precheck-enabled mas
// não é faixa, e mandá-lo aqui derrubaria a secretarIA do cliente.
export type PrecheckTierPlanId =
  | "precheck_start"
  | "precheck_basic"
  | "precheck_advanced";

// POST /billing/precheck/upgrade (Bearer) { plan } — swaps the tenant's PreCheck
// subscription to another tier in place and returns the fresh usage payload
// (same shape as GET .../usage), so the caller can swap it straight into state
// instead of refetching separately. Throws ManageApiError: 409
// `already_on_plan` / `no_active_subscription`, 422 invalid plan.
export async function upgradePrecheckPlan(
  session: Session,
  plan: PrecheckTierPlanId,
): Promise<PrecheckBillingUsage> {
  return manageFetch<PrecheckBillingUsage>(
    "/billing/precheck/upgrade",
    { method: "POST", body: JSON.stringify({ plan }) },
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Doctor professionals API (role=doctor|manager) — Onboarding &
// Multi-Professional contract §7. Backs the "Profissionais" section on
// the secretarIA Configuracao screen (Feature C3).
// ---------------------------------------------------------------------------

// One professional as seen from brain-api's proxy of secretaria's config-status
// (contract §4.3) plus its own user linkage (email/invite state).
export type DoctorProfessional = {
  id: string;
  name: string;
  is_active: boolean;
  has_calendar: boolean;
  has_hours: boolean;
  has_services: boolean;
  complete: boolean;
  linked_user_email: string | null;
  invite_pending: boolean;
};

// GET /doctor/professionals — ALWAYS resolves to an array. The endpoint wraps its
// rows in an `{ items: [...] }` envelope (brain-api schemas/onboarding.py::
// ProfessionalsOut), so the raw body is an OBJECT, not a list. Unwrapping here (and
// tolerating a bare array, in case the envelope is ever dropped) keeps that shape
// detail out of every caller: the Configuração page feeds this straight into
// `list.some(...)` inside a setState updater, which React runs DURING RENDER — a
// non-array there throws past every try/catch and blanks the whole page with
// "Application error: a client-side exception has occurred".
export async function getDoctorProfessionals(
  session: Session,
): Promise<DoctorProfessional[]> {
  const data = await manageFetch<DoctorProfessional[] | { items?: unknown }>(
    "/doctor/professionals",
    {},
    session.token,
  );
  if (Array.isArray(data)) return data;
  const items = (data as { items?: unknown })?.items;
  return Array.isArray(items) ? (items as DoctorProfessional[]) : [];
}

export type ProfessionalInvitePayload = {
  name: string;
  email: string;
  specialty?: string | null;
};

export type ProfessionalInviteResult = {
  // Copyable link the owner shares with the invitee: {FRONTEND_BASE_URL}/convite?token=...
  invite_link: string;
};

// POST /doctor/professionals/invites — open to any tenant portal user (doctor,
// manager or secretary; it stopped being owner-only in the 2026-07-22 round).
// Creates the secretaria professional row, a `doctor` User bound to it, and
// emails `professional_invite` (fail-soft) with the same link this returns.
// Throws ManageApiError 409 `email_already_registered`.
export function createProfessionalInvite(
  session: Session,
  payload: ProfessionalInvitePayload,
): Promise<ProfessionalInviteResult> {
  return manageFetch<ProfessionalInviteResult>(
    "/doctor/professionals/invites",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}

export type SelfProfessionalPayload = {
  name?: string | null;
  specialty?: string | null;
};

export type SelfProfessionalResult = {
  professional_id: string;
};

// POST /doctor/professionals/self — answers "Você também atende pacientes, ou só
// administra a clínica?" by creating/attaching a professional named after the
// caller (or the clinic) and binding it to their OWN user row. The caller should
// re-fetch the session's /auth/me (or re-login) to pick up the new
// professional_id claim — this endpoint does not mint a new token.
//
// 403 `secretary_cannot_be_professional` for a secretary: a receptionist must
// never acquire a professional_id (it would put them in the bookable agenda).
// The UI never offers this to a secretary, so that 403 is a backstop.
export function createSelfProfessional(
  session: Session,
  payload: SelfProfessionalPayload,
): Promise<SelfProfessionalResult> {
  return manageFetch<SelfProfessionalResult>(
    "/doctor/professionals/self",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}

// ---------------------------------------------------------------------------
// Doctor secretaries API (role=doctor|manager|secretary) — the clinic's HUMAN
// receptionists. Backs the "Secretárias" half of the Profissionais section on
// the secretarIA Configuracao screen.
//
// Deliberately NOT modelled on DoctorProfessional: a secretary has no row in
// secretaria's `professionals` table, so there is no calendar/services/hours
// completeness to report — brain-api's `users` table is the whole truth.
// ---------------------------------------------------------------------------

export type DoctorSecretary = {
  user_id: string;
  name: string;
  email: string;
  // True while the single-use invite token is unredeemed (invited, never logged in).
  invite_pending: boolean;
  created_at: string;
};

// GET /doctor/secretaries — always resolves to an array. Same `{ items: [...] }`
// envelope (and the same unwrap-or-tolerate-bare-array defence) as
// getDoctorProfessionals above.
export async function getDoctorSecretaries(session: Session): Promise<DoctorSecretary[]> {
  const data = await manageFetch<DoctorSecretary[] | { items?: unknown }>(
    "/doctor/secretaries",
    {},
    session.token,
  );
  if (Array.isArray(data)) return data;
  const items = (data as { items?: unknown })?.items;
  return Array.isArray(items) ? (items as DoctorSecretary[]) : [];
}

export type SecretaryInvitePayload = {
  name: string;
  email: string;
};

export type SecretaryInviteResult = {
  // Copyable link shared with the invitee: {FRONTEND_BASE_URL}/convite?token=...
  invite_link: string;
};

// POST /doctor/secretaries/invites — open to any tenant portal user, including
// another secretary. Creates a `secretary` User with NO professional linkage and
// emails the (reused) `professional_invite` template, fail-soft — the link comes
// back either way. Throws ManageApiError 409 `email_already_registered`.
export function createSecretaryInvite(
  session: Session,
  payload: SecretaryInvitePayload,
): Promise<SecretaryInviteResult> {
  return manageFetch<SecretaryInviteResult>(
    "/doctor/secretaries/invites",
    { method: "POST", body: JSON.stringify(payload) },
    session.token,
  );
}
