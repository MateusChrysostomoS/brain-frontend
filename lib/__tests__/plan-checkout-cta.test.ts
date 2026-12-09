import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CtaDecision } from "../add-product";

const hydrated = vi.hoisted(() => ({
  read: { kind: "checkout" } as CtaDecision,
  hydrate: true,
  calls: 0,
}));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    // Supply the add-product decision the mount read learned (first state slot); render the
    // actual component.
    // Other state slots keep their initial values, so this tests JSX wiring, not API mocks.
    // With `hydrate: false` every slot keeps its initial value: the first paint.
    useState: (initial: unknown) => [
      hydrated.hydrate && hydrated.calls++ === 0 ? hydrated.read : initial,
      () => {},
    ],
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("../../app/(site)/_components/LaunchWaitlistModal", () => ({ LaunchWaitlistModal: () => null }));
vi.mock("../../app/(site)/_lib/launch", () => ({ isPurchaseGated: () => false }));

import { PlanCheckoutCta } from "../../app/(site)/_components/PlanCheckoutCta";

function markup(plan: "precheck_basic" | "secretaria_basico" = "precheck_basic") {
  return renderToStaticMarkup(createElement(PlanCheckoutCta, {
    plan, catalogIds: [plan], label: "Contratar PreCheck",
  }));
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  hydrated.calls = 0;
  hydrated.hydrate = true;
  hydrated.read = { kind: "checkout" };
});

describe("PlanCheckoutCta rendered label", () => {
  it("uses the hydrated add-product decision in the visible button", () => {
    hydrated.read = { kind: "add-product", product: "precheck" };
    const rendered = markup();
    expect(rendered).toContain("Adicionar à minha assinatura</button>");
    expect(rendered).not.toContain("Contratar PreCheck</button>");
  });
  it("keeps the card label for the ordinary checkout", () => {
    expect(markup()).toContain("Contratar PreCheck</button>");
  });
});

// Owner decision 2026-12-09: no plan has a test period, so the card promises nothing
// about billing under the button, whoever is buying and however the page hydrated.
describe("PlanCheckoutCta promises no test period", () => {
  const PROMISES = /Sem cobrança|período de teste|teste de conexão|Coexistence/i;

  it("renders only the button for a secretarIA card on the first paint", () => {
    hydrated.hydrate = false;
    const rendered = markup("secretaria_basico");
    expect(rendered).not.toMatch(PROMISES);
    expect(rendered).toContain("Contratar PreCheck</button>");
  });

  it("renders no billing promise once hydrated, for any decision", () => {
    for (const read of [
      { kind: "checkout" },
      { kind: "add-product", product: "precheck" },
      { kind: "blocked", message: "Regularize o pagamento para adicionar." },
    ] as CtaDecision[]) {
      hydrated.calls = 0;
      hydrated.read = read;
      expect(markup("secretaria_basico")).not.toMatch(PROMISES);
    }
  });
});
