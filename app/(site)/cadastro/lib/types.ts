// types.ts — local state shapes for the /cadastro wizard. Kept separate from
// the step components so CadastroWizard's state machine and each step's props
// stay easy to read.

import type {
  SignupIntakeFbPage,
  SignupIntakePriorApi,
  SignupIntakeWhatsappUsage,
} from "@/lib/manage-api";

export type ContactFields = {
  name: string;
  clinicName: string;
  email: string;
  whatsappPhone: string;
  // The password the visitor chooses on this first card — the account is registered
  // (and the visitor logged in) the moment this step is submitted, so they can log
  // back in later regardless of whether they finish the wizard or pay.
  password: string;
  confirmPassword: string;
  // Honeypot — always empty for real visitors (see ContactStep).
  website: string;
};

export const EMPTY_CONTACT: ContactFields = {
  name: "",
  clinicName: "",
  email: "",
  whatsappPhone: "",
  password: "",
  confirmPassword: "",
  website: "",
};

// The add-ons the /cadastro wizard can offer today (Task 1a) — only for a secretarIA
// purchase, see the plan.planId gate in CadastroWizard's nextAfterEligibility. Shared
// between CadastroWizard (initial preselection from plan.catalogIds) and AddonsStep
// (rendering + the PATCH payload) so the two can never drift apart.
// `pix_deposit` left this list on 2026-10-28: the sinal via Pix is a standard
// secretarIA capability now, no longer sold as an add-on (brain-api reports it
// `available: false` either way).
export type SignupAddonId = "analytics_bi_advanced";
export const SIGNUP_ADDON_IDS: readonly SignupAddonId[] = ["analytics_bi_advanced"];

// Every step the wizard can visit. `plan` opens the wizard only when the plan's
// family has more than one sellable option (planChoices in lib/plans.ts): the
// PreCheck tiers, or secretarIA monthly/yearly once the launch gate is open.
// With nothing to choose, the wizard starts at `contact`.
// `dedicated_number` and `page_creation` are conditional guided screens, and
// `addons`/`test_window` are shown only for a secretarIA purchase — see
// CadastroWizard's transition table.
export type StepId =
  | "plan"
  | "contact"
  | "usage"
  | "dedicated_number"
  | "prior_api"
  | "fb_page"
  | "page_creation"
  | "addons"
  | "test_window"
  | "summary";

export type WizardAnswers = {
  contact: ContactFields;
  whatsappUsage: SignupIntakeWhatsappUsage | null;
  priorApi: SignupIntakePriorApi | null;
  fbPage: SignupIntakeFbPage | null;
  // Add-on catalog ids selected on the addons step (Task 1a). Starts as the
  // intersection of the incoming plan.catalogIds with SIGNUP_ADDON_IDS (see
  // CadastroWizard) so a `?catalog=` link that already names an add-on shows it
  // pre-checked; stays empty for a PreCheck-only signup, which never visits the step.
  selectedAddonIds: string[];
};

export const EMPTY_ANSWERS: WizardAnswers = {
  contact: EMPTY_CONTACT,
  whatsappUsage: null,
  priorApi: null,
  fbPage: null,
  selectedAddonIds: [],
};
