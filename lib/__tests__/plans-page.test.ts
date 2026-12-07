import { describe, expect, it } from "vitest";

import type { Entitlements, PersonalMembership, Session } from "../manage-api";
import type { OfferPlanId } from "../offer-routing";
import {
  NO_TRIAL_NOTE,
  noTrialNote,
  offerAction,
  plansBoot,
  probeSignedIn,
  readPlansBoot,
  type PlansBootDeps,
} from "../plans-page";
import { PLANS_PAGE_OFFERS } from "../../app/(site)/app/planos/offers";

// TASK-115 / Plan 4 Task 5 — the logged-in plans page /app/planos. A purchase starts
// here, so the two pure decisions below carry the money risk: which clinic is buying
// (plansBoot) and what each plan card may do for it (offerAction).

const ent = (over: Partial<Entitlements>): Entitlements => ({
  precheck: true,
  secretaria: false,
  plan: "precheck_basic",
  precheckPlan: null,
  clinicName: "C",
  status: "active",
  secretariaTier: null,
  addons: {},
  limits: {},
  ...over,
});

describe("offerAction", () => {
  it.each<[Entitlements | null, OfferPlanId, boolean, string]>([
    [null, "secretaria_anual", false, "checkout"],
    [ent({ status: "canceled" }), "secretaria_anual", false, "checkout"],
    [ent({}), "precheck_basic", false, "current"],
    [ent({}), "secretaria_anual", false, "contact"],
    [ent({}), "complete_clinic_combo", false, "contact"],
    [ent({}), "secretaria_basico", false, "add-product"],
    [ent({ status: "trialing" }), "secretaria_basico", false, "blocked"],
    [ent({}), "precheck_advanced", false, "contact"],
    [ent({}), "secretaria_basico", true, "gated"],
    [ent({ plan: "secretaria_anual", precheck: false, secretaria: true }), "precheck_basic", false, "blocked"],
    [ent({ plan: "secretaria_anual", precheck: false, secretaria: true, status: "canceled" }), "precheck_basic", false, "checkout"],
  ])("offerAction(%j, %s, gated=%s) -> %s", (e, plan, gated, kind) =>
    expect(offerAction(e, plan, gated).kind).toBe(kind));

  it("the gate wins over everything, even for the clinic's current plan", () => {
    expect(offerAction(ent({ plan: "secretaria_basico", secretaria: true, precheck: false }), "secretaria_basico", true))
      .toEqual({ kind: "gated" });
  });

  it("recognises the PreCheck tier of a dual clinic as current", () => {
    const dual = ent({ precheck: true, secretaria: true, plan: "secretaria_basico", precheckPlan: "precheck_basic" });
    expect(offerAction(dual, "precheck_basic", false)).toEqual({ kind: "current" });
    expect(offerAction(dual, "secretaria_basico", false)).toEqual({ kind: "current" });
  });

  it("never sends a live subscription to a second checkout", () => {
    for (const status of ["active", "trialing", "past_due", "unpaid"]) {
      for (const plan of PLANS_PAGE_OFFERS.map((o) => o.plan)) {
        expect(offerAction(ent({ status }), plan, false).kind).not.toBe("checkout");
      }
    }
  });

  it("carries decideCta's message on a blocked add-product", () => {
    expect(offerAction(ent({ status: "past_due" }), "secretaria_basico", false)).toEqual({
      kind: "blocked",
      message: "Regularize o pagamento para adicionar.",
    });
  });
});

describe("plansBoot", () => {
  const m = (id: string, status: PersonalMembership["status"] = "active"): PersonalMembership => ({
    userId: id,
    tenantId: `t-${id}`,
    clinicName: `Clínica ${id}`,
    status,
  });
  const session = (over: Partial<Session>): Session => ({
    token: "tok",
    tenantId: "t-1",
    email: "a@b.c",
    role: "manager",
    ...over,
  });

  it("asks a multi-clinic account which clinic, never picks one", () => {
    expect(plansBoot({ session: null, hasPersonalAccount: true, memberships: [m("a"), m("b"), m("c", "revoked")], destination: "/app/planos" }))
      .toEqual({ kind: "choose-clinic", clinics: [{ userId: "a", clinicName: "Clínica a" }, { userId: "b", clinicName: "Clínica b" }] });
    expect(plansBoot({ session: null, hasPersonalAccount: true, memberships: [m("a")], destination: "/app/planos" })).toEqual({ kind: "select", userId: "a" });
    expect(plansBoot({ session: null, hasPersonalAccount: false, memberships: null, destination: "/app/planos?plan=secretaria_anual&catalog=secretaria_anual" }))
      .toEqual({ kind: "login", href: "/login?next=%2Fapp%2Fplanos%3Fplan%3Dsecretaria_anual%26catalog%3Dsecretaria_anual" });
  });

  it("an admin session gets the admin notice, whatever else is known", () => {
    expect(plansBoot({ session: session({ role: "admin", tenantId: "" }), hasPersonalAccount: false, memberships: null, destination: "/app/planos" }))
      .toEqual({ kind: "admin" });
    expect(plansBoot({ session: session({ role: "admin" }), hasPersonalAccount: true, memberships: [m("a")], destination: "/app/planos" }))
      .toEqual({ kind: "admin" });
  });

  it("a clinic session is ready", () => {
    expect(plansBoot({ session: session({}), hasPersonalAccount: false, memberships: null, destination: "/app/planos" }))
      .toEqual({ kind: "ready" });
  });

  it("an account with no active clinic is told so", () => {
    expect(plansBoot({ session: null, hasPersonalAccount: true, memberships: [], destination: "/app/planos" }))
      .toEqual({ kind: "no-clinic" });
    expect(plansBoot({ session: null, hasPersonalAccount: true, memberships: [m("a", "revoked"), m("b", "pending_invite")], destination: "/app/planos" }))
      .toEqual({ kind: "no-clinic" });
  });

  it("ignores an active membership without a user id (cannot be selected)", () => {
    const orphan: PersonalMembership = { userId: null, tenantId: "t-x", clinicName: "X", status: "active" };
    expect(plansBoot({ session: null, hasPersonalAccount: true, memberships: [orphan, m("a")], destination: "/app/planos" }))
      .toEqual({ kind: "select", userId: "a" });
  });

  it("a session without a clinic and no account never bounces back to /login", () => {
    // The legacy-login fallback (forced password change) can leave a tenantless session:
    // sending it to /login would only return it here after the next sign-in.
    expect(plansBoot({ session: session({ tenantId: "" }), hasPersonalAccount: false, memberships: null, destination: "/app/planos" }))
      .toEqual({ kind: "no-clinic" });
  });

  it("a session without a clinic still uses the account's memberships when there are some", () => {
    expect(plansBoot({ session: session({ tenantId: "" }), hasPersonalAccount: true, memberships: [m("a"), m("b")], destination: "/app/planos" }))
      .toMatchObject({ kind: "choose-clinic" });
  });

  it("the login href only ever carries the rebuilt /app/planos destination", () => {
    const boot = plansBoot({ session: null, hasPersonalAccount: false, memberships: null, destination: "https://evil.example/x" });
    expect(boot).toEqual({ kind: "login", href: "/login?next=%2Fapp%2Fplanos" });
  });
});

// Ruling R15: a logged-in purchase has no test period (the landing promises one only
// to NEW accounts), so every buyable card that includes secretarIA says so.
describe("noTrialNote", () => {
  it("is the exact honest line", () => {
    expect(NO_TRIAL_NOTE).toBe("Sem período de teste: a cobrança começa assim que você confirmar o pagamento.");
  });

  it.each<[Entitlements | null, OfferPlanId, boolean, boolean]>([
    // buyable secretarIA offers (checkout or add-product): the line shows
    [null, "secretaria_basico", false, true],
    [null, "secretaria_anual", false, true],
    [null, "complete_clinic_combo", false, true],
    [ent({}), "secretaria_basico", false, true],
    // PreCheck-only cards: never
    [null, "precheck_start", false, false],
    [null, "precheck_basic", false, false],
    [null, "precheck_advanced", false, false],
    // "Fale com a equipe" / "Em breve" / current / blocked: no purchase, no line
    [ent({}), "secretaria_anual", false, false],
    [ent({}), "complete_clinic_combo", false, false],
    [null, "secretaria_basico", true, false],
    [ent({ plan: "secretaria_basico", secretaria: true, precheck: false }), "secretaria_basico", false, false],
    [ent({ status: "past_due" }), "secretaria_basico", false, false],
  ])("noTrialNote(%j, %s, gated=%s) shows=%s", (e, plan, gated, shows) =>
    expect(noTrialNote(plan, offerAction(e, plan, gated))).toBe(shows ? NO_TRIAL_NOTE : null));
});

describe("PLANS_PAGE_OFFERS", () => {
  it("lists the three PreCheck tiers, then the secretarIA offers and the combo", () => {
    expect(PLANS_PAGE_OFFERS.map((o) => o.plan)).toEqual([
      "precheck_start",
      "precheck_basic",
      "precheck_advanced",
      "secretaria_basico",
      "secretaria_anual",
      "complete_clinic_combo",
    ]);
  });

  it("each card shows the pricing entry that sells that plan", () => {
    for (const { plan, pricing } of PLANS_PAGE_OFFERS) expect(pricing.catalogIds).toEqual([plan]);
  });
});

// Review Focus 2: the boot must not treat a failed personal-account probe (network, 5xx)
// as "no account" — that would fall through to an older clinic cookie and buy for that
// clinic without asking. Only a clean "no account" (null, which the resume returns on
// 401) may fall through.
describe("readPlansBoot", () => {
  const clinicSession: Session = { token: "old", tenantId: "t-old", email: "a@b.c", role: "manager" };
  const membership = (id: string): PersonalMembership => ({ userId: id, tenantId: `t-${id}`, clinicName: id, status: "active" });
  function deps(over: Partial<PlansBootDeps>): PlansBootDeps & { cookieReads: number } {
    const d = {
      cookieReads: 0,
      getSession: () => null,
      ensurePersonalAccount: async () => null,
      listPersonalMemberships: async () => [],
      ensureSession: async () => { d.cookieReads++; return clinicSession; },
      ...over,
    };
    return d;
  }

  it("a failed account probe reaches the retry screen, never the cookie clinic", async () => {
    const d = deps({ ensurePersonalAccount: async () => { throw new Error("network"); } });
    await expect(readPlansBoot(d, "/app/planos")).rejects.toThrow("network");
    expect(d.cookieReads).toBe(0);
  });

  it("a multi-clinic account is asked even when an older clinic cookie exists", async () => {
    const d = deps({
      ensurePersonalAccount: async () => ({ email: "a@b.c", name: "A" }),
      listPersonalMemberships: async () => [membership("a"), membership("b")],
    });
    expect((await readPlansBoot(d, "/app/planos")).kind).toBe("choose-clinic");
    expect(d.cookieReads).toBe(0);
  });

  it("no account at all (401 -> null) falls back to the clinic cookie", async () => {
    const d = deps({});
    expect(await readPlansBoot(d, "/app/planos")).toEqual({ kind: "ready" });
    expect(d.cookieReads).toBe(1);
  });

  it("a clinic session already open in this tab is used without probing", async () => {
    const d = deps({ getSession: () => clinicSession, ensurePersonalAccount: async () => { throw new Error("must not run"); } });
    expect(await readPlansBoot(d, "/app/planos")).toEqual({ kind: "ready" });
  });
});

// /assinar probes "signed in?" and then navigates client-side to /app/planos, whose
// readPlansBoot reads the SAME in-memory session. The fake below keeps that memory
// like lib/manage-api does: resuming the refresh cookie puts its clinic in memory.
describe("probeSignedIn then readPlansBoot (the /assinar -> /app/planos path)", () => {
  const cookieClinic: Session = { token: "old", tenantId: "t-old", email: "a@b.c", role: "manager" };
  const membership = (id: string): PersonalMembership => ({ userId: id, tenantId: `t-${id}`, clinicName: id, status: "active" });
  function memoryDeps(account: { email: string; name: string } | null | "error"): PlansBootDeps & { memory: Session | null } {
    const d: PlansBootDeps & { memory: Session | null } = {
      memory: null,
      getSession: () => d.memory,
      ensurePersonalAccount: async () => {
        if (account === "error") throw new Error("network");
        return account;
      },
      listPersonalMemberships: async () => [membership("a"), membership("b")],
      ensureSession: async () => {
        d.memory = d.memory ?? cookieClinic;
        return d.memory;
      },
    };
    return d;
  }

  it("a two-clinic account with an older clinic cookie is signed in AND still asked which clinic", async () => {
    const d = memoryDeps({ email: "a@b.c", name: "A" });
    expect(await probeSignedIn(d)).toBe(true);
    expect(d.memory).toBeNull();
    expect((await readPlansBoot(d, "/app/planos")).kind).toBe("choose-clinic");
  });

  it("no personal account: the cookie clinic counts as signed in (legacy single-clinic login)", async () => {
    const d = memoryDeps(null);
    expect(await probeSignedIn(d)).toBe(true);
    expect(await readPlansBoot(d, "/app/planos")).toEqual({ kind: "ready" });
  });

  it("a failed account probe answers signed out without resuming the cookie clinic", async () => {
    const d = memoryDeps("error");
    expect(await probeSignedIn(d)).toBe(false);
    expect(d.memory).toBeNull();
  });

  it("nobody signed in at all answers false", async () => {
    const d = memoryDeps(null);
    d.ensureSession = async () => null;
    expect(await probeSignedIn(d)).toBe(false);
  });
});
