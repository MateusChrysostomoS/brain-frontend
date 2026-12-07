"use client";

// CadastroWizard — owns all step state for the /cadastro flow (Feature 0); the
// branching transition table lives in ../lib/steps.ts. O wizard abre no PlanStep
// quando a família do plano tem mais de uma opção comprável (faixas do PreCheck,
// secretarIA mensal/anual) e no ContactStep quando não tem. A escolha do plano
// precisa vir ANTES do primeiro card: o plano viaja no POST que cria a conta e o backend recusa
// trocá-lo depois (`plan_change_not_allowed`). The FIRST card (ContactStep) REGISTERS the
// account: on submit the wizard calls registerSignup (creating the tenant + owner user
// + inert entitlement + linked intent) and saveSession(), so the lead is captured in the
// DB and the visitor is logged in before they answer another question — even if they
// abandon the wizard or never pay. Steps are pushed onto a history stack on every forward
// move so "Voltar" always returns to the exact previous step, including the two
// conditional guided screens. Up to two more steps sit right before `summary` for
// secretarIA-bearing purchases: `addons` (Task 1a, not for the combo) and
// `test_window` (the WhatsApp Coexistence connection-test-window explainer).

import { useMemo, useState } from "react";
import { WizardShell } from "./WizardShell";
import { PlanStep } from "./PlanStep";
import { ContactStep } from "./ContactStep";
import { WhatsappUsageStep } from "./WhatsappUsageStep";
import { DedicatedNumberGuide } from "./DedicatedNumberGuide";
import { PriorApiStep } from "./PriorApiStep";
import { FacebookPageStep } from "./FacebookPageStep";
import { PageCreationGuide } from "./PageCreationGuide";
import { AddonsStep } from "./AddonsStep";
import { TestWindowExplainerStep } from "./TestWindowExplainerStep";
import { SummaryStep } from "./SummaryStep";
import { registerSignup, requestSignupEmailCode, saveSession, ManageApiError } from "@/lib/manage-api";
import { EMPTY_ANSWERS, SIGNUP_ADDON_IDS, type StepId, type WizardAnswers } from "../lib/types";
import { planChoices, type ResolvedPlan } from "../lib/plans";
import { nextStepId } from "../lib/steps";
import { createClinicRoute } from "@/lib/new-clinic";

// Ordinal position per step, used only for the progress bar (0..8). Branches
// that skip a conditional screen simply jump positions instead of by one —
// a minor visual jump, not worth a fully dynamic step count.
const PROGRESS: Record<StepId, number> = {
  plan: 0,
  contact: 1,
  usage: 2,
  dedicated_number: 3,
  prior_api: 4,
  fb_page: 5,
  page_creation: 6,
  addons: 7,
  test_window: 8,
  summary: 9,
};
const LAST_INDEX = 9;

const PROGRESS_LABEL: Record<StepId, string> = {
  plan: "Plano",
  contact: "Dados de contato",
  usage: "Uso do WhatsApp",
  dedicated_number: "Número dedicado",
  prior_api: "Histórico do número",
  fb_page: "Página no Facebook",
  page_creation: "Criar Página",
  addons: "Complementos",
  test_window: "Período de teste",
  summary: "Revisão",
};

type CadastroWizardProps = {
  plan: ResolvedPlan;
  // Especialidade escolhida na vitrine do PreCheck, quando o visitante veio de lá
  // (/comecar -> /cadastro?precheck_template_slug=...). Decide qual dos 30 templates
  // a clínica recebe no provisionamento; ausente => brain-api usa "clinica-geral".
  precheckTemplateSlug?: string;
};

export function CadastroWizard({
  plan: planInicial,
  precheckTemplateSlug,
}: CadastroWizardProps) {
  // As faixas compráveis da mesma família (PreCheck Basic/Advanced). Vazio =
  // não há decisão a tomar, e o wizard abre direto no ContactStep.
  const choices = useMemo(() => planChoices(planInicial), [planInicial]);

  // O plano é ESTADO, não mais só uma prop: o passo `plan` pode trocá-lo antes do
  // registro. Depois do registro ele congela — ver o guarda do `onBack` abaixo.
  const [plan, setPlan] = useState<ResolvedPlan>(planInicial);
  // Lazy init: preselect any add-on already named in the incoming `?catalog=`
  // (intersected against the two known offerable ids) so a marketing link that
  // already names an add-on shows it pre-checked on the addons step.
  const [answers, setAnswers] = useState<WizardAnswers>(() => ({
    ...EMPTY_ANSWERS,
    selectedAddonIds: SIGNUP_ADDON_IDS.filter((id) => planInicial.catalogIds.includes(id)),
  }));
  const [step, setStep] = useState<StepId>(choices.length > 0 ? "plan" : "contact");
  const [history, setHistory] = useState<StepId[]>([]);

  // --- Registration state (set once, at the first-card submit) ---
  // The signup intent id drives the later Stripe Checkout call; once set, it also marks
  // "already registered" so returning to the contact step doesn't re-register (which
  // would 409 on the visitor's own just-created email).
  const [intentId, setIntentId] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [showLoginLink, setShowLoginLink] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState("");
  const awaitingCode = verificationEmail !== null && !intentId;

  function goNext() {
    setHistory((h) => [...h, step]);
    setStep(nextStepId(step, answers, plan));
  }

  function goBack() {
    if (history.length === 0) return;
    setStep(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  }

  // Troca a faixa escolhida no passo `plan`. Só é chamável antes do registro: o
  // passo não é alcançável depois dele (o "Voltar" do ContactStep some), e o
  // backend recusaria a troca de qualquer forma.
  function selectPlan(planId: string) {
    const escolhido = choices.find((c) => c.planId === planId);
    if (escolhido) setPlan(escolhido);
  }

  function patchContact(patch: Partial<WizardAnswers["contact"]>) {
    if (patch.email !== undefined && patch.email.trim().toLowerCase() !== verificationEmail) {
      setVerificationEmail(null);
      setEmailCode("");
      setRegisterError(null);
      setShowLoginLink(false);
    }
    setAnswers((a) => ({ ...a, contact: { ...a.contact, ...patch } }));
  }

  // Register the account on first-card submit, then advance. Idempotent from the UI's
  // side: once registered (intentId set), a second submit (e.g. after "Voltar") just
  // advances — the account already exists and its email can't be re-registered.
  async function handleContactSubmit(resend = false) {
    if (intentId) {
      goNext();
      return;
    }
    setRegisterError(null);
    setShowLoginLink(false);
    setRegistering(true);
    const email = answers.contact.email.trim().toLowerCase();
    try {
      if (email !== verificationEmail || resend) {
        await requestSignupEmailCode(email, answers.contact.website);
        setVerificationEmail(email);
        setEmailCode("");
        return;
      }
      const { intentId: newIntentId, session } = await registerSignup({
        name: answers.contact.name.trim(),
        clinic_name: answers.contact.clinicName.trim(),
        email,
        email_code: emailCode,
        whatsapp_phone: answers.contact.whatsappPhone.trim(),
        password: answers.contact.password,
        catalog_ids: plan.catalogIds,
        precheck_template_slug: precheckTemplateSlug,
        website: answers.contact.website,
      });
      // Persist the session immediately — the visitor is now logged in.
      saveSession(session);
      setIntentId(newIntentId);
      setEmailCode("");
      goNext();
    } catch (e) {
      const status = e instanceof ManageApiError ? e.status : 0;
      if (status === 400) {
        setRegisterError("Código inválido ou expirado. Confira o código ou solicite um novo.");
      } else if (status === 409) {
        setRegisterError("Você já tem conta Brain — entre para contratar.");
        setShowLoginLink(true);
      } else if (status === 422) {
        setRegisterError("Confira os dados e a senha e tente novamente.");
      } else if (status === 429) {
        setRegisterError("Muitas tentativas. Aguarde um instante e tente de novo.");
      } else {
        setRegisterError(
          email !== verificationEmail || resend
            ? "Não foi possível enviar o código agora. Tente novamente."
            : "Não foi possível criar sua conta agora. Tente novamente.",
        );
      }
    } finally {
      setRegistering(false);
    }
  }

  return (
    <WizardShell progress={PROGRESS[step] / LAST_INDEX} progressLabel={PROGRESS_LABEL[step]}>
      {step === "plan" && (
        <PlanStep
          choices={choices}
          selectedId={plan.planId}
          onSelect={selectPlan}
          onNext={goNext}
        />
      )}
      {step === "contact" && (
        <ContactStep
          value={answers.contact}
          onChange={patchContact}
          planLabel={plan.label}
          planTagline={plan.tagline}
          onSubmit={() => void handleContactSubmit()}
          awaitingCode={awaitingCode}
          emailCode={emailCode}
          onEmailCodeChange={setEmailCode}
          onResendCode={() => void handleContactSubmit(true)}
          submitting={registering}
          serverError={registerError}
          showLoginLink={showLoginLink}
          loginHref={`/login?${new URLSearchParams({ next: createClinicRoute(plan.planId, plan.catalogIds) })}`}
          // Some depois do registro: o plano já está gravado no intent e o
          // backend recusa trocá-lo (`plan_change_not_allowed`).
          onBack={history.length > 0 && !intentId ? goBack : undefined}
        />
      )}
      {step === "usage" && (
        <WhatsappUsageStep
          value={answers.whatsappUsage}
          onChange={(v) => setAnswers((a) => ({ ...a, whatsappUsage: v }))}
          onNext={goNext}
          onBack={goBack}
        />
      )}
      {step === "dedicated_number" && <DedicatedNumberGuide onNext={goNext} onBack={goBack} />}
      {step === "prior_api" && (
        <PriorApiStep
          value={answers.priorApi}
          onChange={(v) => setAnswers((a) => ({ ...a, priorApi: v }))}
          onNext={goNext}
          onBack={goBack}
        />
      )}
      {step === "fb_page" && (
        <FacebookPageStep
          value={answers.fbPage}
          onChange={(v) => setAnswers((a) => ({ ...a, fbPage: v }))}
          onNext={goNext}
          onBack={goBack}
        />
      )}
      {step === "page_creation" && <PageCreationGuide onNext={goNext} onBack={goBack} />}
      {step === "addons" && (
        <AddonsStep
          intentId={intentId}
          plan={plan}
          selected={answers.selectedAddonIds}
          onSelectedChange={(ids) => setAnswers((a) => ({ ...a, selectedAddonIds: ids }))}
          onNext={goNext}
          onSkip={() => setStep("test_window")}
          onBack={goBack}
        />
      )}
      {step === "test_window" && (
        <TestWindowExplainerStep onNext={goNext} onSkip={() => setStep("summary")} onBack={goBack} />
      )}
      {step === "summary" && (
        <SummaryStep answers={answers} plan={plan} intentId={intentId} onBack={goBack} />
      )}
    </WizardShell>
  );
}
