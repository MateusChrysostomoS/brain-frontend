import { describe, expect, it } from "vitest";

import {
  CONSOLE_ORIGIN,
  PLANS_NEXT_PATH,
  anonymousCheckoutRoute,
  checkoutAudience,
  checkoutErrorMessage,
  courtesySuccessRoute,
  showsTrialNotice,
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

// Controller ruling R2 (TASK-115): the "Sem cobrança agora" trial notice is true only for
// purchases that start a trial — an anonymous visitor's signup and the explicit
// "nova clínica" creation. A clinic session buying for its own clinic gets NO trial in
// brain-api, so the card would be charged at once: the notice must not be shown there.
describe("checkoutAudience / showsTrialNotice", () => {
  const clinic = { tenantId: "t-1", role: "manager" };

  it("a clinic session buying for its own clinic is the clinic audience", () => {
    expect(checkoutAudience({ newClinic: false, session: clinic })).toBe("clinic");
    expect(checkoutAudience({ newClinic: false, session: { tenantId: "t-1", role: "doctor" } })).toBe("clinic");
  });

  it("the nova-clinica intent wins over any session", () => {
    expect(checkoutAudience({ newClinic: true, session: clinic })).toBe("new-clinic");
    expect(checkoutAudience({ newClinic: true, session: null })).toBe("new-clinic");
  });

  it("no session, an admin, or a session without a clinic is a visitor", () => {
    expect(checkoutAudience({ newClinic: false, session: null })).toBe("visitor");
    expect(checkoutAudience({ newClinic: false, session: { tenantId: "", role: "admin" } })).toBe("visitor");
    expect(checkoutAudience({ newClinic: false, session: { tenantId: "t-1", role: "admin" } })).toBe("visitor");
    expect(checkoutAudience({ newClinic: false, session: { tenantId: "", role: "manager" } })).toBe("visitor");
  });

  it("shows the trial notice only to purchases that get a trial, never before the session is known", () => {
    expect(showsTrialNotice("visitor")).toBe(true);
    expect(showsTrialNotice("new-clinic")).toBe(true);
    expect(showsTrialNotice("clinic")).toBe(false);
    expect(showsTrialNotice(null)).toBe(false);
  });
});
