// Pins the commercial copy of the three secretarIA offers (TASK-115). The strings
// are display-only, but each amount has to match the Stripe Price behind the
// catalog id: showing one value and charging another is a bug the customer only
// finds on the card statement.

import { describe, expect, it } from "vitest";
import {
  ANNUAL_DISCOUNT_NOTE,
  PRECHECK_QUOTA,
  PRICING,
  SECRETARIA_USAGE_NOTE,
} from "../pricing";

describe("secretarIA offers", () => {
  it("prices the three secretarIA offers exactly as the spec", () => {
    expect(PRICING.secretaria).toMatchObject({
      name: "secretarIA Mensal",
      amount: "R$ 149,99",
      unit: "/mês",
      catalogIds: ["secretaria_basico"],
      usageNote: SECRETARIA_USAGE_NOTE,
    });
    expect(PRICING.secretariaAnual).toMatchObject({
      name: "secretarIA Anual",
      amount: "R$ 1.498,89",
      unit: "/ano",
      catalogIds: ["secretaria_anual"],
      usageNote: SECRETARIA_USAGE_NOTE,
      discountNote: "mais de R$ 300 de desconto",
    });
    expect(PRICING.combo).toMatchObject({
      name: "PreCheck + secretarIA",
      amount: "R$ 339,99",
      unit: "/mês",
      catalogIds: ["complete_clinic_combo"],
      usageNote: SECRETARIA_USAGE_NOTE,
    });
    expect(SECRETARIA_USAGE_NOTE).toBe("+ R$ 5 por consulta marcada pela secretarIA");
    expect(ANNUAL_DISCOUNT_NOTE).toBe("mais de R$ 300 de desconto");
  });

  it("the combo promises PreCheck Basic's quota from PRECHECK_QUOTA", () => {
    expect(PRICING.combo.features.join(" ")).toContain(`${PRECHECK_QUOTA.basic} pré-consultas por mês`);
  });
});
