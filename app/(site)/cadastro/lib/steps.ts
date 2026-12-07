// steps.ts — the /cadastro branching transition table, kept out of CadastroWizard
// so it can be tested without a DOM.

import { isPrecheckPlan, type ResolvedPlan } from "./plans";
import type { StepId, WizardAnswers } from "./types";

// The branching transition table (spec §A): Q1 "none" detours through the
// dedicated-number guide; Q4 "no" detours through the page-creation guide. A
// PreCheck purchase (isPrecheckPlan) skips the WhatsApp/Meta questionnaire
// entirely — that flow exists only to gate secretarIA's WhatsApp Coexistence
// requirement — so `contact` goes straight to `summary` for it.
export function nextStepId(current: StepId, answers: WizardAnswers, plan: ResolvedPlan): StepId {
  switch (current) {
    case "plan":
      return "contact";
    case "contact":
      return isPrecheckPlan(plan) ? "summary" : "usage";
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
      return "test_window";
    case "test_window":
    case "summary":
      return "summary";
  }
}

// Shared by both eligibility-question exits (fb_page's "yes*" answers and the
// page_creation guide's "Entendi, continuar"). secretarIA on its own, monthly or
// yearly, gets the add-ons step and then the connection-test-window explainer;
// the combo goes straight to the explainer.
function nextAfterEligibility(plan: ResolvedPlan): StepId {
  switch (plan.planId) {
    case "secretaria_basico":
    case "secretaria_anual":
      return "addons";
    case "complete_clinic_combo":
      return "test_window";
    default:
      return "summary";
  }
}
