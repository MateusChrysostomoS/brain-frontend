// SummaryStep rendered: the last screen before paying. The combo has no choice
// step, so this is where the wizard shows the per-appointment fee.

import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import { SummaryStep } from "../../_components/SummaryStep";
import { SECRETARIA_USAGE_NOTE } from "../../../_lib/pricing";
import { resolvePlan } from "../plans";
import { EMPTY_ANSWERS } from "../types";

vi.stubGlobal("React", React);

function markup(query: string): string {
  const plan = resolvePlan(new URLSearchParams(query))!;
  return renderToStaticMarkup(
    createElement(SummaryStep, { answers: EMPTY_ANSWERS, plan, intentId: "i1", onBack: () => {} }),
  );
}

const count = (html: string) => html.split(SECRETARIA_USAGE_NOTE).length - 1;

describe("SummaryStep per-appointment fee", () => {
  it.each(["secretaria_basico", "secretaria_anual", "complete_clinic_combo"])(
    "shows it once, right before the coupon link, for %s",
    (plan) => {
      const html = markup(`plan=${plan}`);
      expect(count(html)).toBe(1);
      expect(html).toContain(`${SECRETARIA_USAGE_NOTE}</p><div class="cad-cupom">`);
    },
  );

  it.each(["precheck_start", "precheck_basic", "precheck_advanced"])(
    "does not show it for a PreCheck-only selection (%s)",
    (plan) => {
      expect(count(markup(`plan=${plan}`))).toBe(0);
    },
  );
});

// Owner decision 2026-12-09: no plan has a test period, so the last screen before paying
// promises nothing about billing starting later.
describe("SummaryStep promises no test period", () => {
  it.each(["secretaria_basico", "secretaria_anual", "complete_clinic_combo", "precheck_basic"])(
    "says nothing about a test period or a deferred charge for %s",
    (plan) => {
      expect(markup(`plan=${plan}`)).not.toMatch(/Sem cobrança|período de teste|teste de conexão|Coexistence/i);
    },
  );
});
