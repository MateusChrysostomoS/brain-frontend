import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Owner decision 2026-12-09: no plan has a test period, so nothing on the sites may offer,
// promise or explain one. This guard reads the SOURCE (node environment, no jsdom): the
// screens and client calls that existed only for the test period are gone, and no
// user-visible text in app/, components/ or lib/ advertises it.
//
// What may still mention a trial: the DISPLAY of a subscription that is already
// `trialing` (the billing badge label and the "wait until the test period ends" block
// message), because such subscriptions can exist from before the decision.

const repoRoot = process.cwd();
const exists = (rel: string) => existsSync(path.join(repoRoot, rel));

describe("the test-period screens are gone", () => {
  it.each([
    "app/(site)/_components/CheckoutTrialNotice.tsx",
    "app/(site)/cadastro/_components/TestWindowExplainerStep.tsx",
    "app/(site)/app/reativar/page.tsx",
    "app/(site)/app/reativar/reativar.css",
    "app/(site)/app/reativar/_components/RestartButton.tsx",
  ])("%s does not exist", (rel) => {
    expect(exists(rel)).toBe(false);
  });
});

// Every non-test source file under the three source roots.
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.join(repoRoot, dir))) {
    const rel = `${dir}/${entry}`;
    const full = path.join(repoRoot, rel);
    if (statSync(full).isDirectory()) {
      if (entry === "__tests__" || entry === "node_modules") continue;
      out.push(...sourceFiles(rel));
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      out.push(rel);
    }
  }
  return out;
}

const SOURCES = ["app", "components", "lib"].flatMap((root) => sourceFiles(root));

// Drop comments: a comment may say what was removed; a string literal may not advertise it.
const code = (rel: string) =>
  readFileSync(path.join(repoRoot, rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

describe("no user-visible text offers or explains a test period", () => {
  const FORBIDDEN: [string, RegExp][] = [
    ["the pre-checkout notice", /Sem cobrança agora/i],
    ["the activation test", /teste de ativação/i],
    ["the connection test", /teste de conexão/i],
    ["the WhatsApp Coexistence promise", /WhatsApp\s+Coexistence/i],
    ["the /app/planos contrast line", /Sem período de teste/i],
    ["the restart action", /Reiniciar (o )?(período|teste)/i],
    ["the explainer step", /Como funciona o período de teste/i],
    ["the restart route", /\/app\/reativar/],
    ["the test-window endpoints", /onboarding\/test-window/],
    // Variant wordings of the same promise (the phrases above are exact; these catch rewrites).
    ["any 'free' or 'no charge' test promise", /gr[aá]tis|sem cobran[cç]a|sem custo/i],
    ["any 'N days of test' promise", /dias de teste|experimente \d+ dias|\d+ dias (gr[aá]tis|de teste|sem)/i],
  ];

  it.each(FORBIDDEN)("%s appears nowhere in app/, components/ or lib/", (_name, pattern) => {
    const hits = SOURCES.filter((rel) => pattern.test(code(rel)));
    expect(hits).toEqual([]);
  });

  it("only the legacy status display still says 'período de teste'", () => {
    const hits = SOURCES.filter((rel) => /período de teste/i.test(code(rel))).sort();
    expect(hits).toEqual(["lib/add-product.ts", "lib/billing-copy.ts"]);
  });

  it("the purchase components carry no trial wiring", () => {
    for (const rel of [
      "app/(site)/_components/PlanCheckoutCta.tsx",
      "app/(site)/cadastro/_components/SummaryStep.tsx",
      "app/(site)/cadastro/_components/CadastroWizard.tsx",
      "app/(site)/app/planos/page.tsx",
    ]) {
      expect(code(rel), rel).not.toMatch(/TrialNotice|getCheckoutTrialDays|test_window|TestWindow|noTrial/);
    }
  });
});
