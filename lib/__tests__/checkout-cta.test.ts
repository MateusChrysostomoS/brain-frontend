import { describe, expect, it } from "vitest";

import {
  CONSOLE_ORIGIN,
  PLANS_NEXT_PATH,
  anonymousCheckoutRoute,
  checkoutErrorMessage,
  courtesySuccessRoute,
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
    "keeps the new-lead /cadastro wizard for origem=%s",
    (origem) => {
      const route = anonymousCheckoutRoute({
        origem,
        plan: "precheck_basic",
        catalogIds: ["precheck_basic", "precheck_start"],
      });
      expect(route).toBe("/cadastro?plan=precheck_basic&catalog=precheck_basic%2Cprecheck_start");
    },
  );
});

// TASK-093: anything that carries the secretarIA uses the secretarIA-labelled
// routes on the Brain; a PreCheck-only purchase keeps the current ones.
describe("secretarIA purchases use the /secretaria routes", () => {
  it.each([
    [["secretaria_basico"], "plan=secretaria_basico&catalog=secretaria_basico"],
    [["complete_clinic_combo"], "plan=complete_clinic_combo&catalog=complete_clinic_combo"],
    [
      ["precheck_basic", "secretaria_basico"],
      "plan=precheck_basic&catalog=precheck_basic%2Csecretaria_basico",
    ],
  ])("sends %j to /secretaria/cadastro", (catalogIds, query) => {
    const plan = query.split("&")[0].replace("plan=", "");
    expect(anonymousCheckoutRoute({ origem: null, plan, catalogIds })).toBe(`/secretaria/cadastro?${query}`);
  });

  it("still sends a visitor from the console to /login, whatever the plan", () => {
    expect(
      anonymousCheckoutRoute({ origem: CONSOLE_ORIGIN, plan: "secretaria_basico", catalogIds: ["secretaria_basico"] }),
    ).toBe("/login?next=%2F%23planos&origem=console");
  });

  it("keeps a PreCheck-only purchase on /cadastro", () => {
    expect(
      anonymousCheckoutRoute({ origem: null, plan: "precheck_advanced", catalogIds: ["precheck_advanced"] }),
    ).toBe("/cadastro?plan=precheck_advanced&catalog=precheck_advanced");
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
