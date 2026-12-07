// SummaryStep rendered: the last screen before paying. The combo has no choice
// step, so this is where the wizard shows the per-appointment fee.

import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("../../../_components/CheckoutTrialNotice", () => ({
  CheckoutTrialNotice: () => createElement("p", null, "TRIAL-NOTICE"),
}));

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
    "shows it once, right by the trial notice, for %s",
    (plan) => {
      const html = markup(`plan=${plan}`);
      expect(count(html)).toBe(1);
      expect(html).toMatch(
        /\+ R\$ 5 por consulta marcada pela secretarIA<\/p><p>TRIAL-NOTICE<\/p>/,
      );
    },
  );

  it.each(["precheck_start", "precheck_basic", "precheck_advanced"])(
    "does not show it for a PreCheck-only selection (%s)",
    (plan) => {
      expect(count(markup(`plan=${plan}`))).toBe(0);
    },
  );
});
