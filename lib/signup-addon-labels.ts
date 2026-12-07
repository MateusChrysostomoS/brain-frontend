// Human names for the add-ons a visitor can pick while signing up. One map shared by the
// signup summary (cadastro/SummaryStep) and the admin "Cadastros" view, so both say the
// same thing; it lives in lib/ so the admin route does not import the signup wizard.

// Task 1a — mirrors the card titles in AddonsStep, but WITHOUT the "(BI)" suffix:
// matches the shorter label already used on /app/billing's "Módulos ativos" list,
// the next place the tenant sees this same id after checkout.
export const ADDON_SUMMARY_LABEL: Record<string, string> = {
  analytics_bi_advanced: "Dashboard Avançado",
  pix_deposit: "Sinal via Pix",
};
