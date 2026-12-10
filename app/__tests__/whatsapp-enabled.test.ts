// With the flag ON the labels and texts kept by TASK-117 come back.
// Release merge (2026-12-10): the TASK-115 funnel removed the WhatsApp questionnaire,
// the connection-test notice and /app/reativar outright (no test period, no WhatsApp
// in the signup). Those screens are no longer behind the flag; they are recoverable
// from the local tag `whatsapp-antes-de-esconder` (tasks/TASK-117/WHATSAPP_RELIGAR.md).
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

import { React, contactStep, homePage, render } from "./whatsapp-screens";
import CreateClinicPage from "../(SignOut)/criar-clinica/page";

void React;

beforeEach(() => {
  state.values = null;
  state.calls = 0;
});

describe("WhatsApp is switched on", () => {
  it("asks for the clinic's WhatsApp number in the signup", () => {
    expect(contactStep("secretaria_basico")).toContain("WhatsApp da clínica");
  });

  it("asks for the new clinic's WhatsApp number when creating a clinic", () => {
    state.values = [{ email: "a@b.co" }, null, true];
    expect(render(CreateClinicPage, {})).toContain("WhatsApp da nova clínica");
  });

  it("keeps the previous FAQ answer", () => {
    expect(homePage()).toContain("O WhatsApp está a caminho");
  });
});
