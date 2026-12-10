"use client";

// SummaryStep — the last step: review + submit. The account is already registered
// (ContactStep did that at the first card), so this step only opens the Stripe Checkout
// session for the existing intent and redirects. This is the cold-signup funnel's last
// screen before Stripe's hosted Checkout page; for a selection that carries the
// secretarIA it shows the per-appointment charge on top of the plan price
// (SECRETARIA_USAGE_NOTE). There is no test period (owner decision 2026-12-09), so
// nothing here says billing starts later, and nothing asks about WhatsApp (the
// secretarIA's WhatsApp does not work yet, same date). The review
// rows also surface `answers.selectedAddonIds` (Task 1a) — the add-on choice AddonsStep
// already PATCHed onto the intent itself before handing off here, so this step only
// displays it, it doesn't send it again.
//
// Também oferece o cupom de cortesia (link "Tenho um cupom"): resgatado, a clínica
// é ativada na hora sem Stripe e o fluxo segue para /checkout/sucesso?courtesy=1,
// que faz o MESMO handoff do caminho pago.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StepHeading, StepActions } from "./WizardShell";
import {
  catalogIncludesSecretaria,
  createPublicCheckoutSession,
  redeemCourtesyCoupon,
  ManageApiError,
} from "@/lib/manage-api";
import { courtesySuccessRoute } from "@/lib/checkout-cta";
import { ADDON_SUMMARY_LABEL } from "@/lib/signup-addon-labels";
import { SECRETARIA_USAGE_NOTE } from "../../_lib/pricing";
import type { ResolvedPlan } from "../lib/plans";
import type { WizardAnswers } from "../lib/types";

type SummaryStepProps = {
  answers: WizardAnswers;
  plan: ResolvedPlan;
  // The signup intent created at registration (ContactStep). Always set by the time the
  // wizard reaches this step; guarded defensively below.
  intentId: string | null;
  onBack: () => void;
};

export function SummaryStep({ answers, plan, intentId, onBack }: SummaryStepProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Cupom de cortesia: fica escondido atrás de um link. Um campo de cupom sempre
  // visível convida todo visitante a procurar um código antes de pagar.
  const [cupomAberto, setCupomAberto] = useState(false);
  const [cupom, setCupom] = useState("");
  const [resgatando, setResgatando] = useState(false);

  async function handleSubmit() {
    if (!intentId) {
      // Defensive: reaching summary implies registration succeeded, but never redirect
      // to Stripe without an intent.
      setError("Sua sessão de cadastro expirou. Recomece o cadastro.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const { checkout_url } = await createPublicCheckoutSession(intentId);
      window.location.assign(checkout_url);
      // Leave `submitting` true — the browser is navigating away to Stripe.
    } catch (e) {
      const status = e instanceof ManageApiError ? e.status : 0;
      if (status === 503) {
        setError("Cobrança ainda não configurada. Fale com a Brain.");
      } else if (status === 409) {
        setError("Este cadastro já foi finalizado. Atualize a página e entre na sua conta.");
      } else if (status === 422) {
        setError("Não foi possível validar os dados. Confira e tente novamente.");
      } else {
        setError("Não foi possível continuar agora. Tente novamente.");
      }
      setSubmitting(false);
    }
  }

  async function resgatarCupom() {
    if (!intentId) {
      setError("Sua sessão de cadastro expirou. Recomece o cadastro.");
      return;
    }
    const codigo = cupom.trim();
    if (!codigo) return;
    setError(null);
    setResgatando(true);
    try {
      await redeemCourtesyCoupon(intentId, codigo);
      // A clínica já está ativa. `?courtesy=1` diz à tela de sucesso para pular o
      // polling (não há Checkout Session para consultar) e ir direto ao handoff —
      // que é o mesmo do caminho pago, retry do 409 do bridge incluído.
      router.push(courtesySuccessRoute(plan.catalogIds));
    } catch (e) {
      const status = e instanceof ManageApiError ? e.status : 0;
      if (status === 422) {
        setError("Cupom inválido ou já utilizado.");
      } else if (status === 409) {
        setError("Este cadastro já foi finalizado. Atualize a página e entre na sua conta.");
      } else if (status === 429) {
        setError("Muitas tentativas. Aguarde um instante e tente de novo.");
      } else {
        setError("Não foi possível validar o cupom agora. Tente novamente.");
      }
      setResgatando(false);
    }
  }

  return (
    <div>
      <StepHeading title="Confira e finalize." desc="Revise seus dados antes de ir para o pagamento." />

      <div style={{ marginBottom: 4 }}>
        <Row label="Plano" value={`${plan.label} · ${plan.tagline}`} />
        <Row label="Nome" value={answers.contact.name} />
        <Row label="Clínica" value={answers.contact.clinicName} />
        <Row label="E-mail" value={answers.contact.email} />
        <Row label="Telefone para contato" value={answers.contact.whatsappPhone} />
        <Row
          label="Complementos"
          value={
            answers.selectedAddonIds.length > 0
              ? answers.selectedAddonIds.map((id) => ADDON_SUMMARY_LABEL[id] ?? id).join(", ")
              : "nenhum"
          }
        />
      </div>

      {error && (
        <p role="alert" style={{ fontSize: 12.5, color: "var(--danger, #c0392b)", marginTop: 16 }}>
          {error}
        </p>
      )}

      {/* The charge on top of the plan price, for every selection that carries the
          secretarIA. The combo has no choice step, so this is where it sees it. */}
      {catalogIncludesSecretaria(plan.catalogIds) && (
        <p className="cad-plan-usage mt-s">{SECRETARIA_USAGE_NOTE}</p>
      )}

      {/* Cortesia: ativa na hora, sem cartão e sem assinatura no Stripe. Fica
          atrás de um link porque um campo sempre visível faz todo visitante
          parar para procurar um código antes de pagar. */}
      <div className="cad-cupom">
        {!cupomAberto ? (
          <button
            type="button"
            className="cad-cupom-link"
            onClick={() => setCupomAberto(true)}
          >
            Tenho um cupom
          </button>
        ) : (
          <div className="cad-cupom-box">
            <label className="cad-cupom-label" htmlFor="cad-cupom-input">
              Cupom de acesso
            </label>
            {/* O cupom manda no plano, não a escolha do visitante: `courtesy.redeem`
                sobrescreve `catalog_ids` com o plano do cupom — senão bastaria
                escolher a faixa cara antes de resgatar um cupom da barata. Desde
                que o wizard passou a ter um passo de escolha (PlanStep), isso
                virou algo que a pessoa pode ter decidido explicitamente, e um
                rebaixamento silencioso seria descoberto só no painel. */}
            <p className="cad-cupom-hint">
              O plano liberado é o do cupom — pode ser diferente do escolhido no
              início do cadastro.
            </p>
            <div className="cad-cupom-row">
              <input
                id="cad-cupom-input"
                className="cad-cupom-input"
                value={cupom}
                onChange={(e) => setCupom(e.target.value)}
                placeholder="Digite seu cupom"
                autoFocus
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                disabled={resgatando || submitting}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    resgatarCupom();
                  }
                }}
              />
              <button
                type="button"
                className="cad-cupom-btn"
                onClick={resgatarCupom}
                disabled={resgatando || submitting || !cupom.trim()}
              >
                {resgatando ? "Validando…" : "Ativar"}
              </button>
            </div>
          </div>
        )}
      </div>

      <StepActions
        onBack={onBack}
        onNext={handleSubmit}
        nextLabel={submitting ? "Processando…" : "Ir para pagamento"}
        nextDisabled={submitting}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="cad-summary-row">
      <span className="cad-summary-label">{label}</span>
      <span className="cad-summary-value">{value}</span>
    </div>
  );
}
