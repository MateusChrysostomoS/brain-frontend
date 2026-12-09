// Guard for the flag OFF (the value that ships): no user-facing surface offers,
// explains or asks about the secretarIA's WhatsApp. The only wording that may
// remain is "WhatsApp em breve".
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const state = vi.hoisted(() => ({ values: null as unknown[] | null, calls: 0 }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    // Lets a test put a screen into the state it reaches after loading.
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
// Open the launch gate so the secretarIA forms are reachable.
vi.mock("../(site)/_lib/launch", () => ({ isPurchaseGated: () => false }));

import {
  React,
  contactStep,
  homePage,
  plan,
  planStep,
  precheckPage,
  reativarPage,
  render,
  summaryStep,
} from "./whatsapp-screens";
import { WHATSAPP_ENABLED } from "@/lib/whatsapp-flag";
import CreateClinicPage from "../(SignOut)/criar-clinica/page";
import BillingPage from "../(site)/app/billing/page";
import { CheckoutTrialNotice } from "../(site)/_components/CheckoutTrialNotice";

// Markup of what a visitor reads, minus the one allowed phrase and the home status
// row, where the word sits next to its own "Em breve" tag.
const visible = (markup: string) =>
  markup
    .replace(/WhatsApp em breve/g, "")
    .replace(/<span>WhatsApp<\/span><span class="mk-status__state">.*?Em breve/g, "")
    .replace(/Funciona pelo WhatsApp\?/g, "");

const FORBIDDEN = /whatsapp|facebook|meta business|coexistence|n[uú]mero dedicado|período de teste/i;

function criarClinica(): string {
  // account, clinic, ready (see the useState order in the page)
  state.values = [{ email: "a@b.co" }, null, true];
  return render(CreateClinicPage, {});
}

beforeEach(() => {
  state.values = null;
  state.calls = 0;
});

describe("WhatsApp is switched off", () => {
  it("ships with the flag off", () => {
    expect(WHATSAPP_ENABLED).toBe(false);
  });

  it.each([
    ["home", homePage],
    ["precheck landing", precheckPage],
    ["plan step", planStep],
    ["contact step (secretarIA)", () => contactStep("secretaria_basico")],
    ["contact step (PreCheck)", () => contactStep("precheck_basic")],
    ["summary (secretarIA)", () => summaryStep("secretaria_basico")],
    ["summary (PreCheck)", () => summaryStep("precheck_basic")],
    ["activation test page", reativarPage],
    ["criar-clinica form", criarClinica],
  ])("%s says nothing about WhatsApp", (_name, screen) => {
    const markup = screen();
    expect(markup.length).toBeGreaterThan(0);
    expect(visible(markup)).not.toMatch(FORBIDDEN);
  });

  it("asks for a plain contact phone", () => {
    expect(contactStep("secretaria_basico")).toContain("Telefone para contato");
    expect(criarClinica()).toContain("Telefone para contato");
  });

  it("shows no connection test notice on a secretarIA purchase", () => {
    state.values = [14];
    expect(render(CheckoutTrialNotice, { catalogIds: plan("secretaria_basico").catalogIds })).toBe("");
  });

  it("does not link the billing screen to the activation test page", () => {
    // loading, loadError, entitlements
    state.values = [
      false,
      null,
      { clinicName: "C", plan: "secretaria_basico", status: "active", addons: {}, limits: {} },
    ];
    const markup = render(BillingPage, {});
    expect(markup).toContain("Gerenciar assinatura");
    expect(markup).not.toContain("/app/reativar");
  });
});

// A new file that names WhatsApp in visible text must be gated and listed here.
describe("source inventory", () => {
  const GATED = [
    // every mention below sits behind WHATSAPP_ENABLED, or is "WhatsApp em breve"
    "app/(SignOut)/criar-clinica/page.tsx",
    "app/(site)/_components/CheckoutTrialNotice.tsx",
    "app/(site)/_components/demo/SecretariaDemo.tsx",
    "app/(site)/admin/tenants/page.tsx",
    "app/(site)/app/reativar/page.tsx",
    "app/(site)/cadastro/_components/CadastroWizard.tsx",
    "app/(site)/cadastro/_components/ContactStep.tsx",
    "app/(site)/cadastro/_components/SummaryStep.tsx",
    "app/(site)/cadastro/lib/plans.ts",
    "app/(site)/page.tsx",
    // components reachable only through the wizard steps the flag removes
    "app/(site)/cadastro/_components/DedicatedNumberGuide.tsx",
    "app/(site)/cadastro/_components/FacebookPageStep.tsx",
    "app/(site)/cadastro/_components/PriorApiStep.tsx",
    "app/(site)/cadastro/_components/TestWindowExplainerStep.tsx",
    "app/(site)/cadastro/_components/WhatsappUsageStep.tsx",
  ];

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const rel = `${dir}/${entry}`;
      if (statSync(path.join(process.cwd(), rel)).isDirectory()) {
        return entry === "__tests__" ? [] : sources(rel);
      }
      return /\.(ts|tsx)$/.test(entry) ? [rel] : [];
    });
  }
  // Comments may name what is hidden; string literals and JSX may not.
  const code = (rel: string) =>
    readFileSync(rel, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

  it("names WhatsApp only in files that are gated", () => {
    // Capital A on purpose: identifiers (whatsappPhone) are not text.
    const found = ["app", "components", "lib"]
      .flatMap(sources)
      .filter((rel) => /WhatsApp/.test(code(rel)));
    expect(found.filter((rel) => !GATED.includes(rel))).toEqual([]);
  });
});
