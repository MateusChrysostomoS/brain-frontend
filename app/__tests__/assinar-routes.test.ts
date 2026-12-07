import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// TASK-115 / Plan 4 — the purchase funnel's account gate.
//
// An anonymous buyer is asked "do you already have an account?" on /assinar before
// any signup, and /cadastro opened without `novo=1` (old link, bookmark, external
// storefront) is sent through that question first.
//
// Asserts on the SOURCE (node environment, no jsdom), like the other guards here.

const repoRoot = process.cwd();
const exists = (rel: string) => existsSync(path.join(repoRoot, rel));
const read = (rel: string) => readFileSync(path.join(repoRoot, rel), "utf8");

// Drop comments so a comment that mentions a call can't satisfy the checks.
const code = (rel: string) =>
  read(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const ASSINAR = "app/(site)/assinar/page.tsx";
const CADASTRO = "app/(site)/cadastro/page.tsx";

describe("/assinar account gate (TASK-115)", () => {
  it("asks the account question and takes its destinations from offer-routing", () => {
    expect(exists(ASSINAR)).toBe(true);
    const src = code(ASSINAR);
    expect(src).toContain("accountGateRoutes(");
    expect(src).toContain("assinarView(");
    expect(src).toContain("Você já tem conta na Brain (PreCheck ou secretarIA)?");
  });

  // The order (personal account before the cookie clinic) is driven in
  // lib/__tests__/plans-page.test.ts ("probeSignedIn then readPlansBoot").
  it("checks the clinic session and the personal account before asking", () => {
    expect(code(ASSINAR)).toContain("probeSignedIn(");
    const lib = code("lib/plans-page.ts");
    expect(lib).toMatch(/probeSignedIn[\s\S]*ensurePersonalAccount\(\)[\s\S]*ensureSession\(\)/);
  });

  it("sends a /cadastro link without novo=1 through the gate", () => {
    const src = code(CADASTRO);
    expect(src).toContain("cadastroGateRedirect(");
    expect(src).toContain("router.replace(");
  });
});

describe("/login on the plans path (TASK-115)", () => {
  const LOGIN = "app/(SignOut)/login/page.tsx";

  it("uses the account login first and offers help for accounts that cannot sign in", () => {
    const src = code(LOGIN);
    expect(src).toContain("plansDestination(");
    expect(src).toContain("shouldUseLegacyLogin(");
    expect(src).toContain("Não consigo entrar");
  });
});

describe("generic Brain signup and privacy after subscribing (TASK-115)", () => {
  const CONTACT = "app/(site)/cadastro/_components/ContactStep.tsx";
  const SUCESSO = "app/(site)/checkout/sucesso/page.tsx";

  it("asks for a clinic or practice, with no privacy text on signup", () => {
    expect(code(CONTACT)).toContain("Nome da clínica ou consultório");
    expect(code(CONTACT)).toContain("WhatsApp para contato");
    expect(code(CONTACT)).toContain("Alguns dados de contato e uma senha para a sua conta na Brain.");
    expect(read(CONTACT)).not.toContain("privacidade");
    expect(read(CONTACT)).not.toContain("WhatsApp da clínica");
  });

  // The behaviour is driven in checkout-sucesso.test.ts.
  it("confirms the privacy policy on /checkout/sucesso", () => {
    const src = code(SUCESSO);
    expect(src).toContain("acceptPrivacyPolicy(");
    expect(src).toContain("privacyPolicyHref(");
    expect(src).toContain("Aceitar e entrar");
  });

  it("says the billing cycle, not the monthly one, starts at approval", () => {
    // The yearly offer shows this notice too.
    const src = code("app/(site)/_components/CheckoutTrialNotice.tsx");
    expect(src.split("o ciclo de cobrança começa na data da aprovação")).toHaveLength(3);
    expect(src).not.toContain("ciclo mensal");
  });

  it("says the same on the wizard's test-window screen, in both of its variants", () => {
    // Yearly buyers reach that screen too.
    const src = code("app/(site)/cadastro/_components/TestWindowExplainerStep.tsx");
    expect(src).toContain("o ciclo de cobrança começa na data da aprovação");
    expect(src).toContain("O ciclo de cobrança começa na data da aprovação");
    expect(src).not.toMatch(/ciclo mensal/i);
  });
});

describe("/app/planos logged-in plans page (TASK-115)", () => {
  const PLANOS = "app/(site)/app/planos/page.tsx";

  it("decides the clinic with plansBoot and each card with offerAction", () => {
    expect(exists(PLANOS)).toBe(true);
    const src = code(PLANOS);
    // The page boots through readPlansBoot, which is where plansBoot( is applied.
    expect(src).toMatch(/[pP]lansBoot\(/);
    expect(code("lib/plans-page.ts")).toMatch(/readPlansBoot[\s\S]*return plansBoot\(/);
    expect(src).toContain("offerAction(");
    expect(src).toContain("PlanCheckoutCta");
  });

  it("reads the offer only through the allow-list and asks which clinic", () => {
    const src = code(PLANOS);
    expect(src).toContain("parseOffer(");
    expect(src).toContain("plansPagePath(");
    expect(src).toContain("selectPersonalClinic(");
    expect(src).toContain("Para qual clínica é a contratação?");
    // No clinic id is ever read from the URL on this page.
    expect(src).not.toContain("vinculo");
  });

  it("asks the launch gate before offering a purchase", () => {
    expect(code(PLANOS)).toContain("isPurchaseGated(");
  });

  // Ruling R15: which cards show it is driven in lib/__tests__/plans-page.test.ts.
  it("renders the no-test-period line from noTrialNote with the page's note style", () => {
    expect(code(PLANOS)).toMatch(/noTrialNote\(plan, action\)/);
    expect(code(PLANOS)).toMatch(/className="planos-note"[^>]*>\{noTrial\}/);
  });

  // readPlansBoot (lib/plans-page.ts) is where the account probe is awaited; its
  // behaviour test is in lib/__tests__/plans-page.test.ts. This guards the source.
  it("boots through readPlansBoot and never swallows the account probe error", () => {
    expect(code(PLANOS)).toContain("readPlansBoot(");
    const boot = code("lib/plans-page.ts").match(/export async function readPlansBoot[\s\S]*?\n}\n/);
    expect(boot).not.toBeNull();
    expect(boot![0]).toContain("deps.ensurePersonalAccount()");
    expect(boot![0]).not.toMatch(/ensurePersonalAccount\(\)\s*\.catch/);
  });
});
