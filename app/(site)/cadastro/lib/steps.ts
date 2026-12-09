// steps.ts — the /cadastro wizard's transition table and progress bar. With
// WHATSAPP_ENABLED off, the WhatsApp/Meta questionnaire and the connection-test
// explainer are skipped: plan -> contact -> addons (secretarIA) -> summary.

import { WHATSAPP_ENABLED } from "@/lib/whatsapp-flag";
import { isPrecheckPlan, type ResolvedPlan } from "./plans";
import type { StepId, WizardAnswers } from "./types";

// Every step in wizard order, with and without the WhatsApp screens. Only used
// for the progress bar: a branch that skips a conditional screen simply jumps
// positions instead of by one.
const ORDER: readonly StepId[] = WHATSAPP_ENABLED
  ? [
      "plan",
      "contact",
      "usage",
      "dedicated_number",
      "prior_api",
      "fb_page",
      "page_creation",
      "addons",
      "test_window",
      "summary",
    ]
  : ["plan", "contact", "addons", "summary"];

// Position of `step`, from 0 (first) to 1 (summary).
export function stepProgress(step: StepId): number {
  return Math.max(ORDER.indexOf(step), 0) / (ORDER.length - 1);
}

// The branching transition table (spec §A): Q1 "none" detours through the
// dedicated-number guide; Q4 "no" detours through the page-creation guide. Both
// eligibility branches converge on `addons` (Task 1a) before `summary` — but only
// for a secretarIA purchase; see nextAfterEligibility. With WhatsApp on, `addons`
// continues to `test_window` (the connection-test-window explainer), reachable only
// via a secretarIA purchase, so it needs no eligibility check of its own.
// A PreCheck purchase (isPrecheckPlan) skips the WhatsApp/Meta questionnaire
// entirely — that flow exists only to gate secretarIA's WhatsApp Coexistence
// requirement — so `contact` goes straight to `summary` for it.
export function nextStepId(current: StepId, answers: WizardAnswers, plan: ResolvedPlan): StepId {
  switch (current) {
    case "plan":
      return "contact";
    case "contact":
      if (isPrecheckPlan(plan)) return "summary";
      return WHATSAPP_ENABLED ? "usage" : nextAfterEligibility(plan);
    case "usage":
      return answers.whatsappUsage === "none" ? "dedicated_number" : "prior_api";
    case "dedicated_number":
      return "prior_api";
    case "prior_api":
      return "fb_page";
    case "fb_page":
      return answers.fbPage === "no" ? "page_creation" : nextAfterEligibility(plan);
    case "page_creation":
      return nextAfterEligibility(plan);
    case "addons":
      return stepAfterAddons();
    case "test_window":
    case "summary":
      return "summary";
  }
}

// Also the target when the add-ons step has nothing to offer and skips itself.
export function stepAfterAddons(): StepId {
  return WHATSAPP_ENABLED ? "test_window" : "summary";
}

// Shared by both eligibility-question exits (fb_page's "yes*" answers and the
// page_creation guide's "Entendi, continuar"): a secretarIA purchase gets the
// add-ons step first; PreCheck has no add-ons to offer today and goes straight to
// the summary/checkout step.
function nextAfterEligibility(plan: ResolvedPlan): StepId {
  return plan.planId === "secretaria_basico" ? "addons" : "summary";
}
