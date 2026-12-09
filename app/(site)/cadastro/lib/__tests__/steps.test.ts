import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_ANSWERS, type StepId, type WizardAnswers } from "../types";
import { resolvePlan } from "../plans";

async function load(whatsapp: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/whatsapp-flag", () => ({ WHATSAPP_ENABLED: whatsapp }));
  return import("../steps");
}

const plan = (id: string) => resolvePlan(new URLSearchParams({ plan: id }))!;

async function walk(whatsapp: boolean, planId: string, answers: WizardAnswers = EMPTY_ANSWERS) {
  const { nextStepId } = await load(whatsapp);
  const path: StepId[] = ["contact"];
  while (path.at(-1) !== "summary" && path.length < 12) {
    path.push(nextStepId(path.at(-1)!, answers, plan(planId)));
  }
  return path;
}

afterEach(() => vi.doUnmock("@/lib/whatsapp-flag"));

describe("wizard path with WhatsApp off", () => {
  it("goes contact -> add-ons -> summary for the secretarIA", async () => {
    expect(await walk(false, "secretaria_basico")).toEqual(["contact", "addons", "summary"]);
  });
  it("goes straight to the summary for PreCheck", async () => {
    expect(await walk(false, "precheck_basic")).toEqual(["contact", "summary"]);
  });
  it("fills the progress bar over the visible steps only", async () => {
    const { stepProgress } = await load(false);
    expect(["plan", "contact", "addons", "summary"].map((s) => stepProgress(s as StepId))).toEqual([
      0,
      1 / 3,
      2 / 3,
      1,
    ]);
  });
});

describe("wizard path with WhatsApp on", () => {
  it("walks every questionnaire screen for the secretarIA", async () => {
    const answers: WizardAnswers = { ...EMPTY_ANSWERS, whatsappUsage: "none", fbPage: "no" };
    expect(await walk(true, "secretaria_basico", answers)).toEqual([
      "contact",
      "usage",
      "dedicated_number",
      "prior_api",
      "fb_page",
      "page_creation",
      "addons",
      "test_window",
      "summary",
    ]);
  });
  it("still skips the questionnaire for PreCheck", async () => {
    expect(await walk(true, "precheck_basic")).toEqual(["contact", "summary"]);
  });
  it("keeps the previous progress positions", async () => {
    const { stepProgress } = await load(true);
    expect(stepProgress("prior_api")).toBe(4 / 9);
    expect(stepProgress("summary")).toBe(1);
  });
});
