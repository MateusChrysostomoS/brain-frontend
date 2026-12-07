// Testes de planChoices/resolvePlan — a lógica que decide QUAL plano o /cadastro
// vai gravar no intent. Vale travar porque o plano é imutável depois do registro
// (`plan_change_not_allowed` no brain-api): um erro aqui não é corrigível pela
// pessoa depois, só apagando a conta.

import { afterEach, describe, expect, it, vi } from "vitest";
import { planChoices, resolvePlan, isPrecheckPlan } from "../plans";
import { PRICING, PRECHECK_QUOTA } from "../../../_lib/pricing";

// The launch gate is a code constant; mocked here so both sides (closed and open)
// are covered whatever the branch currently ships.
const gate = vi.hoisted(() => ({ closed: true }));
vi.mock("../../../_lib/launch", () => ({
  isPurchaseGated: (ids: string[]) =>
    gate.closed && ids.some((i) => i.startsWith("secretaria") || i === "complete_clinic_combo"),
}));

afterEach(() => {
  gate.closed = true;
});

function resolve(qs: string) {
  const plan = resolvePlan(new URLSearchParams(qs));
  if (!plan) throw new Error(`plano não resolvido para ${qs}`);
  return plan;
}

describe("resolvePlan", () => {
  it("resolve as três faixas do PreCheck", () => {
    expect(resolve("plan=precheck_start").planId).toBe("precheck_start");
    expect(resolve("plan=precheck_basic").planId).toBe("precheck_basic");
    expect(resolve("plan=precheck_advanced").planId).toBe("precheck_advanced");
  });

  it("mapeia o id legado 'precheck' para o Basic, não para a faixa mais barata", () => {
    // O alias existe desde o split de 2026-08-01 e significa a faixa que a conta
    // já tinha. Quando o Start entrou embaixo (2026-09-03) foi tentador reapontar
    // o legado para "a faixa de entrada" — isso rebaixaria a cota de todo link e
    // linha antiga em silêncio. Ele continua sendo o Basic, igual na brain-api
    // (catalog.LEGACY_PLAN_ALIASES).
    expect(resolve("plan=precheck").planId).toBe("precheck_basic");
  });

  it("devolve null para plano ausente ou desconhecido", () => {
    expect(resolvePlan(new URLSearchParams(""))).toBeNull();
    expect(resolvePlan(new URLSearchParams("plan=nao_existe"))).toBeNull();
  });

  it("rejects prototype names as plan ids (allow-list membership, not object lookup)", () => {
    expect(resolvePlan(new URLSearchParams("plan=constructor"))).toBeNull();
    expect(resolvePlan(new URLSearchParams("plan=__proto__"))).toBeNull();
  });

  it("drops catalog ids outside the allow-list", () => {
    expect(resolve("plan=secretaria_basico&catalog=secretaria_basico,evil").catalogIds).toEqual(["secretaria_basico"]);
  });

  it("resolves secretaria_anual and the combo", () => {
    expect(resolve("plan=secretaria_anual")).toMatchObject({
      planId: "secretaria_anual",
      label: "secretarIA Anual",
    });
    expect(resolve("plan=complete_clinic_combo")).toMatchObject({
      planId: "complete_clinic_combo",
      label: "PreCheck + secretarIA",
    });
  });

  it("no plan tagline promises WhatsApp or pay-only-for-usage", () => {
    // The channel today is the Portal and secretarIA now has a fixed price, so
    // both old promises are false.
    for (const id of [
      "precheck_start",
      "precheck_basic",
      "precheck_advanced",
      "secretaria_basico",
      "secretaria_anual",
      "complete_clinic_combo",
    ]) {
      expect(resolve(`plan=${id}`).tagline, id).not.toMatch(/WhatsApp|só pelo que usar/);
    }
  });
});

describe("planChoices", () => {
  it("oferece as três faixas do PreCheck, da menor cota para a maior", () => {
    const choices = planChoices(resolve("plan=precheck_basic"));
    expect(choices.map((c) => c.planId)).toEqual([
      "precheck_start",
      "precheck_basic",
      "precheck_advanced",
    ]);
  });

  it("mostra a mesma escolha venha o link de qual faixa vier", () => {
    const deStart = planChoices(resolve("plan=precheck_start")).map((c) => c.planId);
    const deBasic = planChoices(resolve("plan=precheck_basic")).map((c) => c.planId);
    const deAdvanced = planChoices(resolve("plan=precheck_advanced")).map((c) => c.planId);
    expect(deBasic).toEqual(deAdvanced);
    expect(deStart).toEqual(deBasic);
  });

  it("does not invent a choice without two sellable options", () => {
    // With the gate closed no secretarIA option can be sold, so there is nothing
    // to decide and the wizard has to skip the whole step.
    gate.closed = true;
    expect(planChoices(resolve("plan=secretaria_basico"))).toEqual([]);
  });

  it("offers monthly vs yearly only once the gate is open", () => {
    gate.closed = true;
    expect(planChoices(resolve("plan=secretaria_anual"))).toEqual([]);

    gate.closed = false;
    expect(planChoices(resolve("plan=secretaria_anual")).map((c) => c.planId)).toEqual([
      "secretaria_basico",
      "secretaria_anual",
    ]);
  });

  it("offers the combo no choice, even with the gate open", () => {
    gate.closed = false;
    expect(planChoices(resolve("plan=complete_clinic_combo"))).toEqual([]);
  });

  it("shows each secretarIA choice with the price, unit and notes from PRICING", () => {
    gate.closed = false;
    const [monthly, yearly] = planChoices(resolve("plan=secretaria_basico"));
    for (const [choice, priced] of [
      [monthly, PRICING.secretaria],
      [yearly, PRICING.secretariaAnual],
    ] as const) {
      expect(choice.amount).toBe(priced.amount);
      expect(choice.unit).toBe(priced.unit);
      expect(choice.usageNote).toBe(priced.usageNote);
      expect(choice.discountNote).toBe(priced.discountNote);
    }
    // The fee on top of the price must be there for both intervals.
    expect(monthly.usageNote).toBe("+ R$ 5 por consulta marcada pela secretarIA");
    expect(yearly.usageNote).toBe(monthly.usageNote);
    expect(yearly.discountNote).toBe("mais de R$ 300 de desconto");
    expect(monthly.discountNote).toBeUndefined();
  });

  it("herda os add-ons do ?catalog= em toda alternativa", () => {
    // Trocar de FAIXA não pode descartar em silêncio um add-on que o link trazia:
    // seria uma cobrança a menos que ninguém veria.
    const comAddon = resolve("plan=precheck_basic&catalog=precheck_basic,analytics_bi_advanced");
    for (const c of planChoices(comAddon)) {
      expect(c.catalogIds[0]).toBe(c.planId);
      expect(c.catalogIds).toContain("analytics_bi_advanced");
      // e nunca a OUTRA faixa junto — exatamente um plano por seleção.
      expect(c.catalogIds.filter((id) => id.startsWith("precheck_"))).toEqual([c.planId]);
    }
  });

  it("mostra preço e bullets vindos da vitrine, sem redigitar", () => {
    const [start, basic, advanced] = planChoices(resolve("plan=precheck_basic"));
    expect(start.amount).toBe(PRICING.precheckStart.amount);
    expect(start.features).toEqual(PRICING.precheckStart.features);
    expect(basic.amount).toBe(PRICING.precheck.amount);
    expect(basic.features).toEqual(PRICING.precheck.features);
    expect(advanced.amount).toBe(PRICING.precheckAdvanced.amount);
    expect(advanced.features).toEqual(PRICING.precheckAdvanced.features);
  });

  it("anuncia a cota que vem de PRECHECK_QUOTA, não um número redigitado", () => {
    // A divergência que isto trava: por um mês a vitrine prometeu 50/150 enquanto
    // a brain-api concedia 100/300, porque o número estava escrito à mão no JSX.
    // Se alguém redigitar a cota em vez de mudar PRECHECK_QUOTA, este teste cai.
    const [start, basic, advanced] = planChoices(resolve("plan=precheck_basic"));
    expect(start.features[0]).toBe(`${PRECHECK_QUOTA.start} pré-consultas por mês`);
    expect(basic.features[0]).toBe(`${PRECHECK_QUOTA.basic} pré-consultas por mês`);
    expect(advanced.features[0]).toBe(`${PRECHECK_QUOTA.advanced} pré-consultas por mês`);
    // e a escada tem de subir de verdade, senão não são faixas.
    expect(PRECHECK_QUOTA.basic).toBeGreaterThan(PRECHECK_QUOTA.start);
    expect(PRECHECK_QUOTA.advanced).toBeGreaterThan(PRECHECK_QUOTA.basic);
  });

  it("toda alternativa continua sendo PreCheck", () => {
    for (const c of planChoices(resolve("plan=precheck_basic"))) {
      expect(isPrecheckPlan(c)).toBe(true);
    }
  });
});
