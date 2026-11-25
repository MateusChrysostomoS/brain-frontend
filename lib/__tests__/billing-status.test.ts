import { describe, expect, it } from "vitest";
import { humanizeBillingStatus } from "../billing-copy";

// TASK-093 / Plano 1 / adendo item 4. brain-api now stores Stripe `unpaid` as
// status `unpaid` (it used to be `inactive`) and reports it as overdue. The
// "Plano e pagamento" screen must show it as a pending payment, with the same
// badge as `past_due`, not as "Situação não disponível".
describe("humanizeBillingStatus", () => {
  it("shows unpaid as 'Pagamento pendente'", () => {
    expect(humanizeBillingStatus("unpaid").label).toBe("Pagamento pendente");
  });

  it("gives unpaid the same badge as past_due (the overdue look)", () => {
    expect(humanizeBillingStatus("unpaid")).toEqual(humanizeBillingStatus("past_due"));
    expect(humanizeBillingStatus("unpaid").className).toBe("badge--amber");
  });

  it.each([
    ["active", "Ativa", "badge--done"],
    ["trialing", "Período de teste", "badge--done"],
    ["past_due", "Pagamento pendente", "badge--amber"],
    ["canceled", "Inativa", "badge--neutral"],
    ["inactive", "Inativa", "badge--neutral"],
  ])("keeps the existing mapping: %s", (status, label, className) => {
    expect(humanizeBillingStatus(status)).toEqual({ label, className });
  });

  it("still falls back for a status it does not know", () => {
    expect(humanizeBillingStatus("something_new")).toEqual({
      label: "Situação não disponível",
      className: "badge--neutral",
    });
  });
});
