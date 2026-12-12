import { describe, expect, it } from "vitest";

import { PLANS_PAGE_OFFERS } from "@/app/(site)/app/planos/offers";
import { billingProducts, fixedPrices, formatDayMonth, isPeriodFresh } from "../billing-products";

describe("billingProducts", () => {
  it("shows only the product the clinic has", () => {
    expect(billingProducts({ secretaria: true, precheck: false })).toEqual(["secretaria"]);
    expect(billingProducts({ secretaria: false, precheck: true })).toEqual(["precheck"]);
  });

  it("shows both, secretarIA first, for a clinic with the two", () => {
    expect(billingProducts({ secretaria: true, precheck: true })).toEqual(["secretaria", "precheck"]);
  });

  it("shows no product column for a clinic with none", () => {
    expect(billingProducts({ secretaria: false, precheck: false })).toEqual([]);
  });
});

describe("fixedPrices", () => {
  const [first, second] = PLANS_PAGE_OFFERS;

  it("gives the plan's price from the site's pricing source", () => {
    expect(fixedPrices(first.plan, null)).toEqual([
      { planId: first.plan, name: first.pricing.name, amount: first.pricing.amount, unit: first.pricing.unit },
    ]);
  });

  it("gives one line per plan when the clinic bought the two products apart", () => {
    expect(fixedPrices(first.plan, second.plan).map((p) => p.planId)).toEqual([first.plan, second.plan]);
  });

  it("does not repeat the line when both ids are the same plan", () => {
    expect(fixedPrices(first.plan, first.plan)).toHaveLength(1);
  });

  it("gives nothing for a plan the site does not sell", () => {
    expect(fixedPrices("plano-antigo", null)).toEqual([]);
  });
});

describe("isPeriodFresh", () => {
  const now = new Date("2026-12-03T12:00:00Z");

  it("is true during the first days of the period", () => {
    expect(isPeriodFresh("2026-12-01T00:00:00Z", now)).toBe(true);
  });

  it("is false later in the period, before it starts, or with no date", () => {
    expect(isPeriodFresh("2026-11-20T00:00:00Z", now)).toBe(false);
    expect(isPeriodFresh("2026-12-10T00:00:00Z", now)).toBe(false);
    expect(isPeriodFresh(null, now)).toBe(false);
    expect(isPeriodFresh("não é data", now)).toBe(false);
  });
});

describe("formatDayMonth", () => {
  it("answers an empty text for a missing or broken date", () => {
    expect(formatDayMonth(null)).toBe("");
    expect(formatDayMonth("x")).toBe("");
    expect(formatDayMonth("2026-12-15T15:00:00Z")).toBe("15/12");
  });
});
