// With the flag ON the screens are the ones from before TASK-117.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/whatsapp-flag", () => ({ WHATSAPP_ENABLED: true }));
const state = vi.hoisted(() => ({ values: null as unknown[] | null, calls: 0 }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      if (!state.values) return actual.useState(initial);
      const i = state.calls++;
      return [i < state.values.length ? state.values[i] : initial, () => {}];
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams({ plan: "secretaria_basico" }),
}));
vi.mock("../(site)/_lib/launch", () => ({ isPurchaseGated: () => false }));

import {
  React,
  contactStep,
  homePage,
  plan,
  render,
  summaryStep,
} from "./whatsapp-screens";
import CreateClinicPage from "../(SignOut)/criar-clinica/page";
import BillingPage from "../(site)/app/billing/page";
import { CheckoutTrialNotice } from "../(site)/_components/CheckoutTrialNotice";

beforeEach(() => {
  state.values = null;
  state.calls = 0;
});

describe("WhatsApp is switched on", () => {
  it("asks for the clinic's WhatsApp number and promises it in the tagline", () => {
    const markup = contactStep("secretaria_basico");
    expect(markup).toContain("WhatsApp da clínica");
    expect(markup).toContain("Converse e agende no WhatsApp");
    expect(plan("precheck_start").tagline).toBe("Cota mensal de pré-consultas no WhatsApp");
  });

  it("reviews the WhatsApp answers of a secretarIA signup only", () => {
    const secretaria = summaryStep("secretaria_basico");
    expect(secretaria).toContain("Uso do WhatsApp Business App");
    expect(secretaria).toContain("Página no Facebook");
    expect(summaryStep("precheck_basic")).not.toContain("Página no Facebook");
  });

  it("asks the three WhatsApp questions when creating a clinic", () => {
    state.values = [{ email: "a@b.co" }, null, true];
    const markup = render(CreateClinicPage, {});
    expect(markup).toContain("WhatsApp da nova clínica");
    expect(markup).toContain("Uso do WhatsApp Business");
    expect(markup).toContain("Página da clínica no Facebook");
  });

  it("explains the connection test before checkout and links its page from billing", () => {
    state.values = [14];
    expect(
      render(CheckoutTrialNotice, { catalogIds: plan("secretaria_basico").catalogIds }),
    ).toContain("WhatsApp Coexistence");
    state.calls = 0;
    state.values = [
      false,
      null,
      { clinicName: "C", plan: "secretaria_basico", status: "active", addons: {}, limits: {} },
    ];
    expect(render(BillingPage, {})).toContain("/app/reativar");
  });

  it("keeps the previous FAQ answer", () => {
    expect(homePage()).toContain("O WhatsApp está a caminho");
  });
});
