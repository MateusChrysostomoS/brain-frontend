import { describe, expect, it, vi } from "vitest";

import {
  billingClinicHref,
  canSeeBilling,
  firstActiveClinic,
  readBillingClinics,
} from "../billing-clinics";
import type { PersonalMembership, Session } from "../manage-api";

const session = (over: Partial<Session> = {}): Session => ({
  token: "t", tenantId: "tenant-a", email: "a@example.com", role: "manager", accountUserId: "a", ...over,
});
const membership = (id: string, status: PersonalMembership["status"] = "active"): PersonalMembership => ({
  userId: id, tenantId: `tenant-${id}`, clinicName: `Clínica ${id.toUpperCase()}`, status,
});

describe("readBillingClinics", () => {
  it("lists the account's active clinics when there are two or more", async () => {
    const list = async () => [membership("a"), membership("b"), membership("c", "revoked"), membership("d", "pending_invite")];
    expect(await readBillingClinics(session(), list)).toEqual([
      { userId: "a", clinicName: "Clínica A" },
      { userId: "b", clinicName: "Clínica B" },
    ]);
  });

  it("offers nothing to an account with one clinic", async () => {
    expect(await readBillingClinics(session(), async () => [membership("a"), membership("b", "revoked")])).toEqual([]);
  });

  it("does not even ask for a session that did not come from the personal account", async () => {
    const list = vi.fn(async () => [membership("a"), membership("b")]);
    expect(await readBillingClinics(session({ accountUserId: undefined }), list)).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });

  it("offers nothing when the listed clinics are not those of the open session", async () => {
    const list = async () => [membership("b"), membership("c")];
    expect(await readBillingClinics(session(), list)).toEqual([]);
  });

  it("offers nothing when the list cannot be read", async () => {
    expect(await readBillingClinics(session(), async () => { throw new Error("offline"); })).toEqual([]);
  });
});

describe("canSeeBilling", () => {
  it("follows the server's answer", () => {
    expect(canSeeBilling(session({ role: "doctor" }), { canManageBilling: true })).toBe(true);
    expect(canSeeBilling(session({ role: "doctor" }), { canManageBilling: false })).toBe(false);
  });

  it("hides billing from a secretary even with manager flags", () => {
    expect(canSeeBilling(session({ role: "secretary", isManager: true }), { canManageBilling: false })).toBe(false);
  });

  it("keeps the plan visible to a manager of a test clinic, where the server says no to payments", () => {
    expect(canSeeBilling(session({ role: "manager" }), { canManageBilling: false })).toBe(true);
    expect(canSeeBilling(session({ role: "doctor", isOwner: true }), { canManageBilling: false })).toBe(true);
  });

  it("decides from the session's own role when the server does not answer the field", () => {
    expect(canSeeBilling(session({ role: "doctor" }), {})).toBe(false);
    expect(canSeeBilling(session({ role: "secretary" }), {})).toBe(false);
    expect(canSeeBilling(session({ role: "doctor", isManager: true }), {})).toBe(true);
  });
});

describe("billing clinic navigation", () => {
  it("names the chosen clinic in the address", () => {
    expect(billingClinicHref("abc")).toBe("/app/billing?vinculo=abc");
  });

  it("picks the first active clinic at login, never a revoked or pending one", () => {
    expect(firstActiveClinic([membership("a", "revoked"), membership("b", "pending_invite"), membership("c")])).toBe("c");
    expect(firstActiveClinic([membership("a", "revoked")])).toBeNull();
  });
});

describe("getEntitlements", () => {
  it("carries the server's can_manage_billing", async () => {
    const api = await import("../manage-api");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      products: { precheck: false, secretaria: true }, can_manage_billing: false, addons: {}, limits: {},
    }), { status: 200 })));
    expect((await api.getEntitlements(session())).canManageBilling).toBe(false);
    vi.unstubAllGlobals();
  });
});
