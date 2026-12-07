// PlanStep rendered: the choice step serves two families, and its heading and the
// charges shown next to each price have to match the family on screen.

import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../../_lib/launch", () => ({ isPurchaseGated: () => false }));

import { PlanStep } from "../../_components/PlanStep";
import { planChoices, resolvePlan } from "../plans";

vi.stubGlobal("React", React);

const USAGE = "+ R$ 5 por consulta marcada pela secretarIA";
const DISCOUNT = "mais de R$ 300 de desconto";

function markup(plan: string): string {
  const choices = planChoices(resolvePlan(new URLSearchParams({ plan }))!);
  return renderToStaticMarkup(
    createElement(PlanStep, { choices, selectedId: plan, onSelect: () => {}, onNext: () => {} }),
  );
}

const count = (html: string, text: string) => html.split(text).length - 1;

describe("PlanStep", () => {
  it("asks how to pay for secretarIA and shows the per-appointment fee on each choice", () => {
    const html = markup("secretaria_basico");
    expect(html).toContain("Como você quer pagar?");
    expect(html).toContain(
      "A secretarIA é a mesma nos dois planos: muda só se o valor fixo é pago por mês ou por ano.",
    );
    expect(html).not.toContain("PreCheck");
    expect(count(html, USAGE)).toBe(2);
    expect(count(html, DISCOUNT)).toBe(1);
  });

  it("keeps the PreCheck copy for the PreCheck tiers, with no secretarIA charge", () => {
    const html = markup("precheck_basic");
    expect(html).toContain("Escolha o seu plano.");
    expect(html).toContain(
      "Todas as faixas trazem o PreCheck completo — a diferença é quantas pré-consultas entram por mês.",
    );
    expect(html).not.toContain("Como você quer pagar?");
    expect(html).not.toContain(USAGE);
    expect(html).not.toContain(DISCOUNT);
  });
});
