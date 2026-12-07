// The privacy confirmation after subscribing: where the policy link points, and
// the rule that recording the acceptance never keeps a paying customer out.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION, acceptThenEnter, privacyPolicyHref } from "../consent";

describe("privacyPolicyHref", () => {
  it("points at the Portal's policy page", () => {
    expect(privacyPolicyHref("https://portal.brainai.com.br/")).toBe(
      "https://portal.brainai.com.br/privacidade/",
    );
  });

  it("is null for an unusable base", () => {
    for (const base of ["", "javascript:alert(1)", "https://u:p@x.com", null, undefined]) {
      expect(privacyPolicyHref(base), String(base)).toBeNull();
    }
  });

  it("never carries a query or a fragment into the link", () => {
    expect(privacyPolicyHref("https://x.com/?token=abc")).toBeNull();
    expect(privacyPolicyHref("https://x.com/#token=abc")).toBeNull();
  });
});

describe("PRIVACY_VERSION", () => {
  it("is the date of the accepted text", () => {
    expect(PRIVACY_VERSION).toBe("2026-12-07");
  });
});

describe("acceptThenEnter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("enters as soon as the acceptance is recorded, and only once", async () => {
    const enter = vi.fn();
    const accept = vi.fn(async () => {});

    const done = acceptThenEnter(accept, enter);
    await vi.advanceTimersByTimeAsync(0);

    expect(accept).toHaveBeenCalledTimes(1);
    expect(enter).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    await done;
    expect(enter).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("enters when the call fails", async () => {
    const enter = vi.fn();
    await acceptThenEnter(() => Promise.reject(new Error("503")), enter);
    expect(enter).toHaveBeenCalledTimes(1);
  });

  it("enters when the call throws before returning a promise", async () => {
    const enter = vi.fn();
    await acceptThenEnter(() => {
      throw new Error("boom");
    }, enter);
    expect(enter).toHaveBeenCalledTimes(1);
  });

  it("waits about five seconds for a call that never answers, then enters", async () => {
    const enter = vi.fn();
    const done = acceptThenEnter(() => new Promise<never>(() => {}), enter);

    await vi.advanceTimersByTimeAsync(4_999);
    expect(enter).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(enter).toHaveBeenCalledTimes(1);
  });
});
