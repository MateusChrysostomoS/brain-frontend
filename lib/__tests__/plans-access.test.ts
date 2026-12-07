import { describe, expect, it } from "vitest";

import { shouldUseLegacyLogin } from "../plans-access";

// TASK-115 / Plan 4 — on the plans path the account login is tried first; only the
// two answers that mean "this account cannot use the account login" fall back to
// the legacy clinic login. Everything else (wrong password, rate limit) must not.
describe("shouldUseLegacyLogin", () => {
  it("falls back when the account login is not enabled", () => {
    expect(shouldUseLegacyLogin(503, "staff_account_not_enabled")).toBe(true);
  });

  it("falls back when the account must change its password first", () => {
    expect(shouldUseLegacyLogin(409, "requires_password_change")).toBe(true);
  });

  it("does not fall back on wrong credentials, rate limits or other outages", () => {
    expect(shouldUseLegacyLogin(401, "Credenciais inválidas")).toBe(false);
    expect(shouldUseLegacyLogin(429, "")).toBe(false);
    expect(shouldUseLegacyLogin(503, "other")).toBe(false);
  });
});
