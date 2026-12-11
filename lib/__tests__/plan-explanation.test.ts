import { describe, expect, it } from "vitest";
import { PRICING, SECRETARIA_APPOINTMENT_FEE } from "@/app/(site)/_lib/pricing";
import { explainPlan } from "../plan-explanation";

const text = (sections: ReturnType<typeof explainPlan>) =>
  sections.map((s) => [s.title, ...s.lines].join("\n")).join("\n");

describe("explainPlan", () => {
  it("monthly secretarIA: fixed price, R$ 5 per booked appointment, billed on the next invoice", () => {
    const all = text(explainPlan("secretaria_basico"));

    expect(all).toContain(`${PRICING.secretaria.amount}${PRICING.secretaria.unit}`);
    expect(all).toContain(`Cada consulta que a secretarIA marca custa ${SECRETARIA_APPOINTMENT_FEE}`);
    expect(all).toMatch(/fatura seguinte/);
    for (const feature of PRICING.secretaria.features) expect(all).toContain(feature);
  });

  it("yearly secretarIA: the appointments are still charged every month", () => {
    const all = text(explainPlan("secretaria_anual"));

    expect(all).toContain(`${PRICING.secretariaAnual.amount}${PRICING.secretariaAnual.unit}`);
    expect(all).toMatch(/também no plano anual/);
    expect(all).toMatch(/todo mês/);
  });

  it("says what is not charged", () => {
    const [notCharged] = explainPlan("secretaria_basico").filter((s) => s.title === "Não é cobrado");

    expect(notCharged.lines.join(" ")).toMatch(/sua equipe/);
    expect(notCharged.lines.join(" ")).toMatch(/cancelada/);
    expect(notCharged.lines.join(" ")).toMatch(/uma vez só/);
  });

  it("combo: both products on one price, with the appointment fee", () => {
    const all = text(explainPlan("complete_clinic_combo"));

    expect(all).toContain(PRICING.combo.amount);
    expect(all).toContain(SECRETARIA_APPOINTMENT_FEE);
  });

  it("PreCheck only: fixed price and quota, no appointment fee", () => {
    const all = text(explainPlan("precheck_basic"));

    expect(all).toContain(PRICING.precheck.amount);
    expect(all).not.toContain("consulta que a secretarIA marca");
  });

  it("a PreCheck tier on top of the secretarIA lists both prices", () => {
    const all = text(explainPlan("secretaria_anual", "precheck_start"));

    expect(all).toContain(PRICING.secretariaAnual.amount);
    expect(all).toContain(PRICING.precheckStart.amount);
  });

  it("a plan with no price on the site explains nothing", () => {
    expect(explainPlan("free")).toEqual([]);
    expect(explainPlan("unknown_plan")).toEqual([]);
  });

  it("never repeats the R$ 5 literal: it comes from the pricing source", () => {
    expect(SECRETARIA_APPOINTMENT_FEE).toBe("R$ 5");
  });
});
