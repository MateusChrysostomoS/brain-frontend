import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Owner decision 2026-12-09: the secretarIA's WhatsApp does not work, so nothing on the
// sites may offer, explain or ask about it. The only wording that may remain is
// "WhatsApp em breve". This guard reads the SOURCE (node environment, no jsdom): the
// screens that existed only for the WhatsApp connection are gone, and no user-visible
// text in app/, components/ or lib/ names WhatsApp except the allowed lines below.
//
// Also allowed: the buyer's own contact number ("WhatsApp para contato") — it is a way for
// the team to reach the buyer, not the product channel.
//
// Release merge with TASK-117 (2026-12-10): text behind the `WHATSAPP_ENABLED` flag
// (lib/whatsapp-flag.ts, off when shipped) is allowed too — a line that names the flag, or
// the `? "..."` branch right after a line ending in `WHATSAPP_ENABLED`. With the flag off
// those strings never render; whatsapp-hidden.test.ts checks the rendered screens.

const repoRoot = process.cwd();
const exists = (rel: string) => existsSync(path.join(repoRoot, rel));

describe("the WhatsApp screens are gone", () => {
  it.each([
    "app/(site)/cadastro/_components/WhatsappUsageStep.tsx",
    "app/(site)/cadastro/_components/DedicatedNumberGuide.tsx",
    "app/(site)/cadastro/_components/PriorApiStep.tsx",
    "app/(site)/cadastro/_components/FacebookPageStep.tsx",
    "app/(site)/cadastro/_components/PageCreationGuide.tsx",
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

// The lines where the word "WhatsApp" may still appear in visible text.
const ALLOWED_LINES: RegExp[] = [
  /WhatsApp em breve/,
  /WhatsApp para contato/,
  // Home status row: the word is paired with the "em breve" tag right next to it.
  /^<span>WhatsApp<\/span>$/,
  // Home FAQ question; its answer ends in "WhatsApp em breve."
  /^q: "Funciona pelo WhatsApp\?",$/,
];

describe("no user-visible text offers or explains the secretarIA's WhatsApp", () => {
  it("only says 'WhatsApp em breve' (or names the buyer's contact number)", () => {
    const behindFlag = (line: string, prev: string) =>
      line.includes("WHATSAPP_ENABLED") || (line.startsWith("?") && prev.endsWith("WHATSAPP_ENABLED"));
    const offenders = SOURCES.flatMap((rel) => {
      const lines = code(rel)
        .split("\n")
        .map((line) => line.trim());
      return (
        lines
          // Capital A on purpose: identifiers (whatsappPhone, WhatsappUsage) are not text.
          .filter(
            (line, i) =>
              /WhatsApp/.test(line) &&
              !ALLOWED_LINES.some((ok) => ok.test(line)) &&
              !behindFlag(line, i > 0 ? lines[i - 1] : ""),
          )
          .map((line) => `${rel}: ${line}`)
      );
    });
    expect(offenders).toEqual([]);
  });

  const FORBIDDEN: [string, RegExp][] = [
    ["the Facebook Page questions", /Facebook/i],
    ["the Meta Business instructions", /Meta Business/i],
    ["the WhatsApp Coexistence promise", /Coexistence/i],
    ["the dedicated-number guide", /n[uú]mero dedicado/i],
    ["the old intake endpoint", /onboarding\/intake/],
  ];

  it.each(FORBIDDEN)("%s appears nowhere in app/, components/ or lib/", (_name, pattern) => {
    const hits = SOURCES.filter((rel) => pattern.test(code(rel)));
    expect(hits).toEqual([]);
  });

  it("the wizard keeps no WhatsApp state", () => {
    for (const rel of [
      "app/(site)/cadastro/lib/types.ts",
      "app/(site)/cadastro/lib/steps.ts",
      "app/(site)/cadastro/_components/CadastroWizard.tsx",
      "app/(site)/cadastro/_components/SummaryStep.tsx",
      "app/(SignOut)/criar-clinica/page.tsx",
    ]) {
      expect(code(rel), rel).not.toMatch(/whatsappUsage|priorApi|fbPage|prior_api|fb_page|whatsapp_usage|intake/);
    }
  });
});
