// Shared by the two WhatsApp-flag test files: renders the real screens to static
// markup in the node environment (no jsdom). Not a test file itself.
import { React } from "./react-global";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import BrainHomePage from "../(site)/page";
import PreCheckPage from "../precheck/page";
import ReativarPage from "../(site)/app/reativar/page";
import { ContactStep } from "../(site)/cadastro/_components/ContactStep";
import { PlanStep } from "../(site)/cadastro/_components/PlanStep";
import { SummaryStep } from "../(site)/cadastro/_components/SummaryStep";
import { EMPTY_ANSWERS, EMPTY_CONTACT } from "../(site)/cadastro/lib/types";
import { planChoices, resolvePlan } from "../(site)/cadastro/lib/plans";

export function render<P extends object>(component: ComponentType<P>, props: P): string {
  return renderToStaticMarkup(createElement(component, props));
}

export function plan(id: string) {
  const resolved = resolvePlan(new URLSearchParams({ plan: id }));
  if (!resolved) throw new Error(`unknown plan ${id}`);
  return resolved;
}

const noop = () => {};

export function contactStep(planId: string) {
  const { label, tagline } = plan(planId);
  return render(ContactStep, {
    value: EMPTY_CONTACT,
    onChange: noop,
    planLabel: label,
    planTagline: tagline,
    onSubmit: noop,
    submitting: false,
    serverError: null,
    showLoginLink: false,
  });
}

export const planStep = () =>
  render(PlanStep, {
    choices: planChoices(plan("precheck_basic")),
    selectedId: "precheck_basic",
    onSelect: noop,
    onNext: noop,
  });

export const summaryStep = (planId: string) =>
  render(SummaryStep, {
    answers: EMPTY_ANSWERS,
    plan: plan(planId),
    intentId: "intent",
    onBack: noop,
  });

export const homePage = () => render(BrainHomePage, {});
export const precheckPage = () => render(PreCheckPage, {});
export const reativarPage = () => render(ReativarPage, {});

export { React };
