// steps.ts — the /cadastro transition table, kept out of CadastroWizard so it can be
// tested without a DOM.

import type { ResolvedPlan } from "./plans";
import type { StepId } from "./types";

// The wizard asks for the contact data and then goes straight to the end: secretarIA on
// its own, monthly or yearly, gets the add-ons step before the summary; every other
// plan (PreCheck, the combo) goes straight to the summary. There is no questionnaire
// about WhatsApp: the secretarIA's WhatsApp does not work yet (owner decision
// 2026-12-09), so nothing on the sites asks about it. There is no test period either
// (same date), so no step sits between the contact data (or the add-ons) and the summary.
export function nextStepId(current: StepId, plan: ResolvedPlan): StepId {
  switch (current) {
    case "plan":
      return "contact";
    case "contact":
      return plan.planId === "secretaria_basico" || plan.planId === "secretaria_anual"
        ? "addons"
        : "summary";
    case "addons":
    case "summary":
      return "summary";
  }
}

// Ordinal position per step, used only for the progress bar. `summary` is always the last
// position, so the bar fills exactly when the buyer reaches it.
const PROGRESS_POSITION: Record<StepId, number> = {
  plan: 0,
  contact: 1,
  addons: 2,
  summary: 3,
};

// 0..1 for the wizard's progress bar.
export function stepProgress(step: StepId): number {
  return PROGRESS_POSITION[step] / PROGRESS_POSITION.summary;
}

export const PROGRESS_LABEL: Record<StepId, string> = {
  plan: "Plano",
  contact: "Dados de contato",
  addons: "Complementos",
  summary: "Revisão",
};
