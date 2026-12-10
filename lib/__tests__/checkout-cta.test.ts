import { describe, expect, it } from "vitest";

import {
  CONSOLE_ORIGIN,
  PLANS_NEXT_PATH,
  anonymousCheckoutRoute,
  checkoutErrorMessage,
  courtesySuccessRoute,
  isClinicBuyer,
} from "../checkout-cta";
import { safeNextPath } from "../safe-next";

describe("anonymousCheckoutRoute", () => {
  it("sends a visitor coming from the console to /login, back to the plans", () => {
    const route = anonymousCheckoutRoute({
      origem: CONSOLE_ORIGIN,
      plan: "precheck_basic",
      catalogIds: ["precheck_basic"],
    });
    expect(route).toBe("/login?next=%2F%23planos&origem=console");
  });

  it("the next it builds is one /login will actually follow", () => {
    expect(safeNextPath(PLANS_NEXT_PATH)).toBe("/#planos");
  });

  it.each([[null], [""], ["Console"], ["email"]])(
    "sends any other visitor to the /assinar account gate for origem=%s",
    (origem) => {
      const route = anonymousCheckoutRoute({
        origem,
        plan: "precheck_basic",
        catalogIds: ["precheck_basic", "precheck_start"],
      });
      expect(route).toBe("/assinar?plan=precheck_basic&catalog=precheck_basic%2Cprecheck_start");
    },
  );
});

// The /secretaria vs /cadastro signup table moved to accountGateRoutes(...).newAccount
// in offer-routing.test.ts: the anonymous CTA now always goes through /assinar first.
describe("anonymousCheckoutRoute for secretarIA plans", () => {
  it("still sends a visitor from the console to /login, whatever the plan", () => {
    expect(
      anonymousCheckoutRoute({ origem: CONSOLE_ORIGIN, plan: "secretaria_basico", catalogIds: ["secretaria_basico"] }),
    ).toBe("/login?next=%2F%23planos&origem=console");
  });

  it("sends a secretarIA purchase to /assinar with allow-listed values only", () => {
    expect(
      anonymousCheckoutRoute({ origem: null, plan: "secretaria_basico", catalogIds: ["secretaria_basico", "evil"] }),
    ).toBe("/assinar?plan=secretaria_basico&catalog=secretaria_basico");
  });

  it("sends an unknown plan to the bare /assinar", () => {
    expect(anonymousCheckoutRoute({ origem: null, plan: "constructor", catalogIds: [] })).toBe("/assinar");
  });
});

describe("courtesySuccessRoute", () => {
  it("returns to the secretarIA success page for a secretarIA purchase", () => {
    expect(courtesySuccessRoute(["secretaria_basico"])).toBe("/secretaria/checkout/sucesso?courtesy=1");
    expect(courtesySuccessRoute(["complete_clinic_combo"])).toBe("/secretaria/checkout/sucesso?courtesy=1");
  });

  it("keeps /checkout/sucesso for a PreCheck-only purchase", () => {
    expect(courtesySuccessRoute(["precheck_basic"])).toBe("/checkout/sucesso?courtesy=1");
  });
});

describe("checkoutErrorMessage", () => {
  it("explains an existing subscription (409 has_active_subscription)", () => {
    expect(checkoutErrorMessage(409, "has_active_subscription")).toBe(
      "Sua clínica já tem uma assinatura ativa. Recarregue a página para adicionar outro produto a ela.",
    );
  });

  it("does not mistake another 409 for an existing subscription", () => {
    expect(checkoutErrorMessage(409, "No tenant in context")).toBe(
      "Não foi possível iniciar o checkout. Tente novamente.",
    );
  });

  it("explains a staff member without billing rights (403 billing_role_required)", () => {
    expect(checkoutErrorMessage(403, "billing_role_required")).toBe(
      "Só o responsável pela clínica pode contratar.",
    );
  });

  it("explains the test clinic refusal (403 test_tenant_billing_disabled)", () => {
    expect(checkoutErrorMessage(403, "test_tenant_billing_disabled")).toBe(
      "Esta é uma clínica de teste: a contratação pelo site está desativada.",
    );
  });

  it("explains a payment from the earlier signup still in flight (409 checkout_payment_processing)", () => {
    expect(checkoutErrorMessage(409, "checkout_payment_processing")).toBe(
      "O pagamento que você começou no cadastro ainda está sendo confirmado. Aguarde alguns minutos e recarregue a página.",
    );
  });

  it("keeps the existing 503 / 422 / fallback copy", () => {
    expect(checkoutErrorMessage(503, "billing_not_configured")).toBe(
      "Cobrança ainda não configurada. Fale com a Brain.",
    );
    expect(checkoutErrorMessage(422, "unknown_or_unassignable_plan:x")).toBe(
      "Plano indisponível no momento.",
    );
    expect(checkoutErrorMessage(0, "")).toBe("Não foi possível iniciar o checkout. Tente novamente.");
    expect(checkoutErrorMessage(502, "stripe_error")).toBe(
      "Não foi possível iniciar o checkout. Tente novamente.",
    );
  });
});

// Who the card's mount read looks up an entitlement for: a clinic session (a tenant, not
// an admin) buying for its OWN clinic. Everyone else sees the card's ordinary checkout.
describe("isClinicBuyer", () => {
  it("a session with a clinic that is not an admin is a clinic buyer", () => {
    expect(isClinicBuyer({ tenantId: "t-1", role: "manager" })).toBe(true);
    expect(isClinicBuyer({ tenantId: "t-1", role: "doctor" })).toBe(true);
  });

  it("no session, an admin, or a session without a clinic is not", () => {
    expect(isClinicBuyer(null)).toBe(false);
    expect(isClinicBuyer({ tenantId: "", role: "admin" })).toBe(false);
    expect(isClinicBuyer({ tenantId: "t-1", role: "admin" })).toBe(false);
    expect(isClinicBuyer({ tenantId: "", role: "manager" })).toBe(false);
  });
});
