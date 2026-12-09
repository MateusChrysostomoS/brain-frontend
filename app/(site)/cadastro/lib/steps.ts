// steps.ts — the /cadastro branching transition table, kept out of CadastroWizard
// so it can be tested without a DOM.

import { isPrecheckPlan, type ResolvedPlan } from "./plans";
import type { StepId, WizardAnswers } from "./types";

// The branching transition table (spec §A): Q1 "none" detours through the
// dedicated-number guide; Q4 "no" detours through the page-creation guide. A
// PreCheck purchase (isPrecheckPlan) skips the WhatsApp/Meta questionnaire
// entirely — that flow exists only to gate secretarIA's WhatsApp Coexistence
// requirement — so `contact` goes straight to `summary` for it. No plan has a test
// period (owner decision 2026-12-09), so no step sits between the last question (or
// the add-ons) and the summary.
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
    case "summary":
      return "summary";
  }
}

// Shared by both eligibility-question exits (fb_page's "yes*" answers and the
// page_creation guide's "Entendi, continuar"). secretarIA on its own, monthly or
// yearly, gets the add-ons step and then the summary; the combo goes straight to the
// summary.
function nextAfterEligibility(plan: ResolvedPlan): StepId {
  switch (plan.planId) {
    case "secretaria_basico":
    case "secretaria_anual":
      return "addons";
    default:
      return "summary";
  }
}

// Ordinal position per step, used only for the progress bar. Branches that skip a
// conditional screen simply jump positions instead of by one — a minor visual jump,
// not worth a fully dynamic step count. `summary` is always the last position, so the
// bar fills exactly when the buyer reaches it.
const PROGRESS_POSITION: Record<StepId, number> = {
  plan: 0,
  contact: 1,
  usage: 2,
  dedicated_number: 3,
  prior_api: 4,
  fb_page: 5,
  page_creation: 6,
  addons: 7,
  summary: 8,
};

// 0..1 for the wizard's progress bar.
export function stepProgress(step: StepId): number {
  return PROGRESS_POSITION[step] / PROGRESS_POSITION.summary;
}

export const PROGRESS_LABEL: Record<StepId, string> = {
  plan: "Plano",
  contact: "Dados de contato",
  usage: "Uso do WhatsApp",
  dedicated_number: "Número dedicado",
  prior_api: "Histórico do número",
  fb_page: "Página no Facebook",
  page_creation: "Criar Página",
  addons: "Complementos",
  summary: "Revisão",
};
