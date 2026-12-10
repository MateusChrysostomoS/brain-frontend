// Human names for the add-ons a visitor can pick while signing up. One map shared by the
// signup summary (cadastro/SummaryStep) and the admin "Cadastros" view, so both say the
// same thing; it lives in lib/ so the admin route does not import the signup wizard.

// Task 1a — mirrors the card titles in AddonsStep, but WITHOUT the "(BI)" suffix.
// NOT the same name /app/billing shows afterwards: lib/billing-copy.ts calls this id
// "Relatórios detalhados da clínica", while signup and the admin view say "Dashboard
// Avançado". Known and left as is (owner open item, TASK-115) — change both or neither.
export const ADDON_SUMMARY_LABEL: Record<string, string> = {
  analytics_bi_advanced: "Dashboard Avançado",
  pix_deposit: "Sinal via Pix",
};
