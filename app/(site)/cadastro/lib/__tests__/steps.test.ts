// The /cadastro transition table. It decides whether a buyer sees the add-ons step before
// paying. No plan has a test period (owner decision 2026-12-09) and the secretarIA's
// WhatsApp does not work yet (same date), so there are no WhatsApp questions and nothing
// sits between the contact data (or the add-ons) and the summary.

import { describe, expect, it } from "vitest";
import { PROGRESS_LABEL, nextStepId, stepProgress } from "../steps";
import { resolvePlan, type ResolvedPlan } from "../plans";
import type { StepId } from "../types";

function plan(id: string): ResolvedPlan {
  const resolved = resolvePlan(new URLSearchParams({ plan: id }));
  if (!resolved) throw new Error(`unknown plan ${id}`);
  return resolved;
}

const monthly = plan("secretaria_basico");
const yearly = plan("secretaria_anual");
const combo = plan("complete_clinic_combo");
const precheck = plan("precheck_basic");

describe("nextStepId", () => {
  it("goes from the plan choice to the contact data", () => {
    expect(nextStepId("plan", monthly)).toBe("contact");
    expect(nextStepId("plan", precheck)).toBe("contact");
  });

  it("offers the add-ons to secretarIA monthly and yearly right after the contact data", () => {
    expect(nextStepId("contact", monthly)).toBe("addons");
    expect(nextStepId("contact", yearly)).toBe("addons");
  });

  it("takes PreCheck and the combo straight from the contact data to the summary", () => {
    expect(nextStepId("contact", precheck)).toBe("summary");
    expect(nextStepId("contact", plan("precheck_advanced"))).toBe("summary");
    expect(nextStepId("contact", combo)).toBe("summary");
  });

  it("ends at the summary", () => {
    expect(nextStepId("addons", monthly)).toBe("summary");
    expect(nextStepId("addons", yearly)).toBe("summary");
    expect(nextStepId("summary", combo)).toBe("summary");
  });
});

describe("progress bar", () => {
  const flow: StepId[] = ["plan", "contact", "addons", "summary"];

  it("runs from the first step to exactly full at the summary, strictly increasing", () => {
    expect(stepProgress("plan")).toBe(0);
    expect(stepProgress("summary")).toBe(1);
    const values = flow.map(stepProgress);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(new Set(values).size).toBe(flow.length);
  });

  it("labels every step, and none of them is a test period or a WhatsApp question", () => {
    expect(Object.keys(PROGRESS_LABEL).sort()).toEqual([...flow].sort());
    expect(Object.values(PROGRESS_LABEL).join(" ")).not.toMatch(/teste|whatsapp|facebook/i);
  });
});
