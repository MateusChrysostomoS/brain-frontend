import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CtaDecision } from "../add-product";
import type { CheckoutAudience } from "../checkout-cta";

type MountRead = { decision: CtaDecision; audience: CheckoutAudience | null };
const hydrated = vi.hoisted(() => ({
  read: { decision: { kind: "checkout" }, audience: null } as MountRead,
  hydrate: true,
  calls: 0,
}));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    // Supply what the mount read learned (first state slot); render the actual component.
    // Other state slots keep their initial values, so this tests JSX wiring, not API mocks.
    // With `hydrate: false` every slot keeps its initial value: the first paint.
    useState: (initial: unknown) => [
      hydrated.hydrate && hydrated.calls++ === 0 ? hydrated.read : initial,
      () => {},
    ],
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("../../app/(site)/_components/CheckoutTrialNotice", () => ({
  CheckoutTrialNotice: () => createElement("p", null, "TRIAL-NOTICE"),
}));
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
  hydrated.read = { decision: { kind: "checkout" }, audience: null };
});

describe("PlanCheckoutCta rendered label", () => {
  it("uses the hydrated add-product decision in the visible button", () => {
    hydrated.read = { decision: { kind: "add-product", product: "precheck" }, audience: "clinic" };
    const rendered = markup();
    expect(rendered).toContain("Adicionar à minha assinatura</button>");
    expect(rendered).not.toContain("Contratar PreCheck</button>");
  });
  it("keeps the card label for the ordinary checkout", () => {
    expect(markup()).toContain("Contratar PreCheck</button>");
  });
});

// Controller ruling R2: the trial notice ("Sem cobrança agora...") is only true for
// purchases that start a trial.
describe("PlanCheckoutCta trial notice", () => {
  it("is not rendered before the session is known (no flash)", () => {
    hydrated.hydrate = false;
    expect(markup("secretaria_basico")).not.toContain("TRIAL-NOTICE");
  });
  it("is not rendered for a clinic session buying for its own clinic", () => {
    hydrated.read = { decision: { kind: "checkout" }, audience: "clinic" };
    expect(markup("secretaria_basico")).not.toContain("TRIAL-NOTICE");
  });
  it("is rendered for an anonymous visitor and for the nova-clinica intent", () => {
    hydrated.read = { decision: { kind: "checkout" }, audience: "visitor" };
    expect(markup("secretaria_basico")).toContain("TRIAL-NOTICE");
    hydrated.calls = 0;
    hydrated.read = { decision: { kind: "checkout" }, audience: "new-clinic" };
    expect(markup("secretaria_basico")).toContain("TRIAL-NOTICE");
  });
});
