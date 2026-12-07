// The home pricing section (#planos): the three secretarIA-bearing offers, on both
// sides of the launch gate.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The launch gate is a code constant; mocked here so both sides (closed and open)
// are covered whatever the branch currently ships.
const gate = vi.hoisted(() => ({ closed: true }));
vi.mock("../(site)/_lib/launch", () => ({
  isPurchaseGated: (ids: string[]) =>
    gate.closed && ids.some((i) => i.startsWith("secretaria") || i === "complete_clinic_combo"),
}));
// Stands in for the buy button; what the section hands it is what matters here.
vi.mock("../(site)/_components/PlanCheckoutCta", () => ({
  PlanCheckoutCta: (props: { plan: string; catalogIds: string[]; label: string }) =>
    createElement("span", {
      "data-plan": props.plan,
      "data-catalog": props.catalogIds.join(","),
      "data-label": props.label,
    }),
}));
vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) =>
    createElement("a", { href, className }, children),
}));

import { Pricing } from "../../components/landing/Pricing";

function render() {
  return renderToStaticMarkup(createElement(Pricing));
}

beforeEach(() => {
  vi.stubGlobal("React", React);
});

afterEach(() => {
  gate.closed = true;
});

describe("pricing section", () => {
  it("shows prices, the R$ 5 line on each secretarIA offer and the yearly discount", () => {
    const html = render();
    for (const s of ["R$ 149,99", "R$ 1.498,89", "R$ 339,99", "mais de R$ 300 de desconto"]) expect(html).toContain(s);
    expect(html.split("+ R$ 5 por consulta marcada pela secretarIA").length - 1).toBe(3);
  });

  it("while gated, secretarIA offers point to the team; PreCheck stays purchasable", () => {
    gate.closed = true; const html = render();
    expect(html).not.toMatch(/data-plan="(secretaria_basico|secretaria_anual|complete_clinic_combo)"/);
    expect(html).toContain('data-plan="precheck_basic"'); expect(html).toContain("Falar com a equipe");
  });

  it("once launched, all six offers use the checkout button", () => {
    gate.closed = false; const html = render();
    for (const p of ["precheck_start", "precheck_basic", "precheck_advanced", "secretaria_basico", "secretaria_anual", "complete_clinic_combo"]) expect(html).toContain(`data-plan="${p}"`);
  });

  it("sends each secretarIA offer with its own catalog id and label", () => {
    gate.closed = false;
    const html = render();
    for (const [id, label] of [
      ["secretaria_basico", "Contratar mensal"],
      ["secretaria_anual", "Contratar anual"],
      ["complete_clinic_combo", "Contratar PreCheck + secretarIA"],
    ]) {
      expect(html).toContain(`data-plan="${id}" data-catalog="${id}" data-label="${label}"`);
    }
  });

  it("says how to buy in the lead, on both sides of the gate", () => {
    const lead =
      "O PreCheck tem três faixas, pelo volume de pré-consultas do mês. A secretarIA tem plano mensal ou anual, mais R$ 5 por consulta marcada por ela.";
    gate.closed = true;
    expect(render()).toContain(`${lead} Para contratar a secretarIA, fale com a equipe.</p>`);
    gate.closed = false;
    expect(render()).toContain(`${lead} Tudo pode ser contratado aqui mesmo.</p>`);
  });
});
