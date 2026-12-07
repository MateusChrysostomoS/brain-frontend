import { describe, expect, it } from "vitest";

import type { Entitlements, PersonalMembership, Session } from "../manage-api";
import type { OfferPlanId } from "../offer-routing";
import { offerAction, plansBoot } from "../plans-page";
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
