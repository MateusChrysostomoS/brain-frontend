import { describe, expect, it } from "vitest";

import type { AdminTenant } from "@/lib/manage-api";

import { describeDiscount, paymentMarks } from "../payment-marks";

const base: AdminTenant = {
  id: "t1",
  clinic_name: "Clínica",
  created_at: "2026-12-13T00:00:00Z",
  plan: "secretaria_basico",
  status: "active",
  precheck_enabled: false,
  secretaria_enabled: true,
  users_count: 1,
};

// Intl may use a non-breaking space between "R$" and the number.
const norm = (s: string) => s.replace(/ /g, " ");

describe("paymentMarks", () => {
  it("shows nothing for a clinic that does not pay (or an older brain-api)", () => {
    expect(paymentMarks(base)).toEqual([]);
    expect(paymentMarks({ ...base, paying: false })).toEqual([]);
  });

  it("shows only $ for a paying clinic without discount", () => {
    expect(paymentMarks({ ...base, paying: true, discounts: [] }).map((m) => m.label)).toEqual([
      "$",
    ]);
    expect(paymentMarks({ ...base, paying: true }).map((m) => m.label)).toEqual(["$"]);
  });

  it("shows $ and how much the discount takes off", () => {
    const marks = paymentMarks({
      ...base,
      paying: true,
      discounts: [{ amount_off: 4999, percent_off: null, currency: "brl", duration: "forever" }],
    });
    expect(marks.map((m) => norm(m.label))).toEqual(["$", "−R$ 49,99"]);
    expect(norm(marks[1].title)).toBe("Desconto de R$ 49,99 (todo mês)");
  });
});

describe("describeDiscount", () => {
  it("formats a percent coupon", () => {
    const mark = describeDiscount({
      amount_off: null,
      percent_off: 20,
      currency: null,
      duration: "once",
    });
    expect(mark).toEqual({ label: "−20%", title: "Desconto de 20% (só na primeira cobrança)" });
  });

  it("ignores a coupon with no amount", () => {
    expect(
      describeDiscount({ amount_off: null, percent_off: null, currency: null, duration: null }),
    ).toBeNull();
  });
});
