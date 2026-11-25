import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// TASK-093 / Plano 1 / Task 7 — "secretaria" route aliases.
//
// The signup and Stripe-return screens live on the Brain, but the secretarIA now
// gets its own, explicitly labelled URLs (/secretaria/cadastro, ...). Each alias
// only RE-EXPORTS the existing page (no copied code), and the old URLs keep
// working: the Stripe return URLs already issued, e-mail links and bookmarks
// all point at them, and they come from brain-api, which this task never touches.
//
// Asserts on the SOURCE (node environment, no jsdom), like the other guards here.

const repoRoot = process.cwd();
const exists = (rel: string) => existsSync(path.join(repoRoot, rel));
const read = (rel: string) => readFileSync(path.join(repoRoot, rel), "utf8");

// Drop comments so a comment that mentions a path can't satisfy the checks.
const code = (rel: string) =>
  read(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const ROUTES = [
  {
    alias: "app/(site)/secretaria/cadastro/page.tsx",
    original: "app/(site)/cadastro/page.tsx",
    reexport: "../../cadastro/page",
  },
  {
    alias: "app/(site)/secretaria/checkout/sucesso/page.tsx",
    original: "app/(site)/checkout/sucesso/page.tsx",
    reexport: "../../../checkout/sucesso/page",
  },
  {
    alias: "app/(site)/secretaria/checkout/cancelado/page.tsx",
    original: "app/(site)/checkout/cancelado/page.tsx",
    reexport: "../../../checkout/cancelado/page",
  },
];

describe("secretaria route aliases (TASK-093 Plano 1 Task 7)", () => {
  for (const r of ROUTES) {
    it(`${r.alias} exists and only re-exports the current page`, () => {
      expect(exists(r.alias)).toBe(true);
      const src = code(r.alias).trim();
      expect(src).toBe(`export { default } from "${r.reexport}";`);
    });

    it(`the current page ${r.original} is still there`, () => {
      expect(exists(r.original)).toBe(true);
    });

    it(`the re-export target of ${r.alias} resolves to the current page`, () => {
      const aliasDir = path.dirname(path.join(repoRoot, r.alias));
      const target = path.resolve(aliasDir, r.reexport + ".tsx");
      expect(target).toBe(path.join(repoRoot, r.original));
    });
  }
});
