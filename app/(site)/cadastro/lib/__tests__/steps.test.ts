// The /cadastro transition table. It decides whether a buyer sees the WhatsApp
// questionnaire and the add-ons step before paying. No plan has a test period any
// more (owner decision 2026-12-09), so nothing sits between those and the summary.

import { describe, expect, it } from "vitest";
import { PROGRESS_LABEL, nextStepId, stepProgress } from "../steps";
import { resolvePlan, type ResolvedPlan } from "../plans";
import { EMPTY_ANSWERS, type StepId, type WizardAnswers } from "../types";

function plan(id: string): ResolvedPlan {
  const resolved = resolvePlan(new URLSearchParams({ plan: id }));
  if (!resolved) throw new Error(`unknown plan ${id}`);
  return resolved;
}

const monthly = plan("secretaria_basico");
const yearly = plan("secretaria_anual");
const combo = plan("complete_clinic_combo");
const precheck = plan("precheck_basic");

function answers(patch: Partial<WizardAnswers> = {}): WizardAnswers {
  return { ...EMPTY_ANSWERS, ...patch };
}

describe("nextStepId after the eligibility questions", () => {
  it("offers the add-ons to secretarIA monthly and yearly", () => {
    const hasPage = answers({ fbPage: "yes_admin" });
    expect(nextStepId("fb_page", hasPage, monthly)).toBe("addons");
    expect(nextStepId("fb_page", hasPage, yearly)).toBe("addons");
    expect(nextStepId("page_creation", hasPage, monthly)).toBe("addons");
    expect(nextStepId("page_creation", hasPage, yearly)).toBe("addons");
  });

  it("takes the combo straight to the summary", () => {
    expect(nextStepId("fb_page", answers({ fbPage: "yes_admin" }), combo)).toBe("summary");
    expect(nextStepId("page_creation", answers({ fbPage: "no" }), combo)).toBe("summary");
  });

  it("detours through the page-creation guide without a Facebook page", () => {
    for (const p of [monthly, yearly, combo]) {
      expect(nextStepId("fb_page", answers({ fbPage: "no" }), p)).toBe("page_creation");
    }
  });
});

describe("nextStepId elsewhere", () => {
  it("asks the WhatsApp questions for every secretarIA-bearing plan only", () => {
    expect(nextStepId("contact", answers(), monthly)).toBe("usage");
    expect(nextStepId("contact", answers(), yearly)).toBe("usage");
    expect(nextStepId("contact", answers(), combo)).toBe("usage");
    expect(nextStepId("contact", answers(), precheck)).toBe("summary");
  });

  it("keeps the rest of the table", () => {
    expect(nextStepId("plan", answers(), monthly)).toBe("contact");
    expect(nextStepId("usage", answers({ whatsappUsage: "none" }), monthly)).toBe("dedicated_number");
    expect(nextStepId("usage", answers({ whatsappUsage: "business_recent" }), monthly)).toBe("prior_api");
    expect(nextStepId("dedicated_number", answers(), monthly)).toBe("prior_api");
    expect(nextStepId("prior_api", answers(), monthly)).toBe("fb_page");
    expect(nextStepId("addons", answers(), monthly)).toBe("summary");
    expect(nextStepId("addons", answers(), yearly)).toBe("summary");
    expect(nextStepId("summary", answers(), combo)).toBe("summary");
  });
});

describe("progress bar", () => {
  const flow: StepId[] = [
    "plan",
    "contact",
    "usage",
    "dedicated_number",
    "prior_api",
    "fb_page",
    "page_creation",
    "addons",
    "summary",
  ];

  it("runs from the first step to exactly full at the summary, strictly increasing", () => {
    expect(stepProgress("plan")).toBe(0);
    expect(stepProgress("summary")).toBe(1);
    const values = flow.map(stepProgress);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(new Set(values).size).toBe(flow.length);
  });

  it("labels every step, and none of them is a test period", () => {
    expect(Object.keys(PROGRESS_LABEL).sort()).toEqual([...flow].sort());
    expect(Object.values(PROGRESS_LABEL).join(" ")).not.toMatch(/teste/i);
  });
});
