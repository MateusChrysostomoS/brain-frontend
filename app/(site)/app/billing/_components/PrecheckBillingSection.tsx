"use client";

// PrecheckBillingSection — the "Pré-consultas (PreCheck)" sub-block on
// /app/billing. Owns its own fetch of GET /billing/precheck/usage
// (getPrecheckBillingUsage never throws — it resolves null on ANY failure, see
// lib/manage-api.ts), so a hiccup here can NEVER break the rest of the billing
// page: this component simply renders nothing while loading, on fetch failure,
// or when the resolved payload reports precheck_enabled: false (the tenant's
// plan isn't a PreCheck plan at all).
//
// Two actions live here, each owning its own pending/error state (mirrors
// ../../reativar/_components/RestartButton.tsx):
//   - "Comprar mais pré-consultas" -> a quantity field + POST
//     /billing/precheck/topup -> full-page redirect to the returned Stripe
//     Checkout URL. Avulso pré-consultas are priced PER UNIT, so HOW MANY is
//     picked right here and the Checkout Session is created with that quantity
//     fixed — Stripe's hosted page never re-asks for it.
//   - "Fazer upgrade para <faixa>" (uma por faixa ACIMA da atual) -> an inline
//     confirm step -> POST /billing/precheck/upgrade -> swaps the fresh usage
//     payload into state and shows a success notice.
// Never invents a base subscription price client-side — the monthly fee is
// only ever described as "cobrada via assinatura, veja em Gerenciar
// assinatura", pointing at the Stripe-sourced portal below this section.

import { useCallback, useEffect, useState } from "react";
import {
  createPrecheckTopupSession,
  getPrecheckBillingUsage,
  upgradePrecheckPlan,
  ManageApiError,
  type PrecheckBillingUsage,
  type PrecheckTierPlanId,
  type Session,
} from "@/lib/manage-api";
import { formatBRLFromCents } from "@/lib/currency";
import { billingPlanLabel } from "@/lib/billing-copy";
import { clearSession, isSessionExpired } from "../../../_components/usePortalGuard";
import { BrandIcon } from "../../../_components/BrandIcon";
import { pluralize } from "../../_components/format";

type PrecheckBillingSectionProps = {
  session: Session;
};

// Smallest avulso purchase the backend accepts — mirrors brain-api's
// PRECHECK_TOPUP_MIN_QUANTITY (services/billing.py::
// create_precheck_topup_checkout_session answers 422 `quantity_below_minimum`
// under it). Duplicated as a plain constant on purpose: the server is the
// enforcement point, this only keeps the field from ever OFFERING less. The
// ceiling is deliberately NOT mirrored — it is a typo guard, not a number worth
// showing, so an over-the-top quantity is simply reported back from the 422.
const TOPUP_MIN_QUANTITY = 5;

// A escada de faixas do PreCheck, da menor cota para a maior — espelha
// `catalog.PRECHECK_TIER_PLAN_IDS` na brain-api, que é quem valida o destino do
// POST /billing/precheck/upgrade. Duplicada como constante local de propósito,
// mesma razão do TOPUP_MIN_QUANTITY acima: o servidor é a autoridade, isto aqui
// só decide o que OFERECER. Uma faixa que exista lá e falte aqui simplesmente
// não vira botão; o inverso volta 422 e cai no tratamento de erro abaixo.
const PRECHECK_TIERS: readonly { id: PrecheckTierPlanId; label: string }[] = [
  { id: "precheck_start", label: "Inicial" },
  { id: "precheck_basic", label: "Básico" },
  { id: "precheck_advanced", label: "Avançado" },
];

// Formats an ISO date string as a Brazilian date (DD/MM/AAAA); the raw string
// if it fails to parse — mirrors reativar/page.tsx's own formatDate helper.
function formatDatePtBR(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function PrecheckBillingSection({ session }: PrecheckBillingSectionProps) {
  // --- Usage fetch state ---
  const [usage, setUsage] = useState<PrecheckBillingUsage | null>(null);
  const [loading, setLoading] = useState(true);

  // --- "Comprar mais pré-consultas" (Stripe Checkout top-up) ---
  // Held as a STRING so the field can be momentarily empty while being retyped
  // (a number-typed state would coerce that to 0 and fight the user); parsed and
  // bounds-checked on submit, and snapped back to the minimum on blur.
  const [quantity, setQuantity] = useState(String(TOPUP_MIN_QUANTITY));
  const [topupPending, setTopupPending] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);
  const parsedQuantity = Number.parseInt(quantity, 10);
  const quantityValid = Number.isFinite(parsedQuantity) && parsedQuantity >= TOPUP_MIN_QUANTITY;

  // --- "Fazer upgrade para <faixa>" (two-step: confirm, then submit) ---
  // Guarda o ID DA FAIXA em confirmação (null = nenhuma). Um booleano bastava
  // enquanto só existia um destino possível; com três faixas, é o alvo que
  // precisa sobreviver até o clique em "Confirmar".
  const [upgradeTarget, setUpgradeTarget] = useState<PrecheckTierPlanId | null>(null);
  const [upgradePending, setUpgradePending] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeNotice, setUpgradeNotice] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    getPrecheckBillingUsage(session).then((data) => {
      setUsage(data);
      setLoading(false);
    });
  }, [session]);

  useEffect(() => {
    load();
    // Refetch only if the token identity actually changes (mirrors PreCheckPanel).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token]);

  // Shared 401 handling for both actions below — an expired/invalid session
  // means the whole portal session is dead, not just this optional section.
  function handleSessionExpiry(e: unknown): boolean {
    if (!isSessionExpired(e)) return false;
    clearSession();
    window.location.assign("/login");
    return true;
  }

  async function handleTopup() {
    setTopupError(null);
    if (!quantityValid) {
      setTopupError(`A compra mínima é de ${TOPUP_MIN_QUANTITY} pré-consultas.`);
      return;
    }
    setTopupPending(true);
    try {
      const url = await createPrecheckTopupSession(session, parsedQuantity);
      window.location.assign(url);
      // Leave `topupPending` true — the browser is navigating away to Stripe.
    } catch (e) {
      if (handleSessionExpiry(e)) return;
      const status = e instanceof ManageApiError ? e.status : 0;
      const detail = e instanceof ManageApiError ? e.message : "";
      setTopupError(
        status === 503
          ? "Cobrança ainda não configurada. Fale com a Brain."
          : status === 409
            ? "Seu plano atual não permite comprar pré-consultas avulsas."
            : status === 422 && detail === "quantity_below_minimum"
              ? `A compra mínima é de ${TOPUP_MIN_QUANTITY} pré-consultas.`
              : status === 422
                ? "Quantidade acima do máximo por compra. Reduza e tente novamente."
                : "Não foi possível iniciar a compra agora. Tente novamente.",
      );
      setTopupPending(false);
    }
  }

  async function handleUpgrade(targetId: PrecheckTierPlanId, targetLabel: string) {
    setUpgradeError(null);
    setUpgradeNotice(false);
    setUpgradePending(true);
    try {
      const fresh = await upgradePrecheckPlan(session, targetId);
      setUsage(fresh);
      setUpgradeTarget(null);
      setUpgradeNotice(true);
    } catch (e) {
      if (handleSessionExpiry(e)) return;
      const status = e instanceof ManageApiError ? e.status : 0;
      const detail = e instanceof ManageApiError ? e.message : "";
      if (status === 409 && detail === "already_on_plan") {
        setUpgradeError(`Sua clínica já está no plano ${targetLabel}.`);
      } else if (status === 409 && detail === "no_active_subscription") {
        setUpgradeError("Sua clínica precisa de uma assinatura ativa para mudar de plano.");
      } else if (status === 402 || detail === "payment_action_required") {
        setUpgradeError("Confira a forma de pagamento da assinatura e tente novamente.");
      } else if (status === 422) {
        setUpgradeError("Não foi possível mudar de plano. Tente novamente.");
      } else {
        setUpgradeError("Não foi possível mudar de plano agora. Tente novamente.");
      }
    } finally {
      setUpgradePending(false);
    }
  }

  // Nothing to show yet, the fetch failed, or this tenant's plan isn't a
  // PreCheck plan at all — the rest of /app/billing renders normally either way.
  if (loading) return null;
  if (!usage || !usage.precheck_enabled) return null;

  const pct = usage.quota > 0 ? Math.min(100, Math.round((usage.used / usage.quota) * 100)) : 0;
  const spendLabel = formatBRLFromCents(usage.spend.topup_cents);

  // Só as faixas ACIMA da atual viram botão: quem já está no topo — ou num plano
  // que nem é faixa do PreCheck, como o combo — não vê oferta nenhuma. O backend
  // aceita a troca nos dois sentidos, mas downgrade é conversa de retenção, não
  // um botão de autoatendimento.
  const currentTierIndex = PRECHECK_TIERS.findIndex((t) => t.id === usage.plan);
  const upgradeTargets =
    currentTierIndex < 0 ? [] : PRECHECK_TIERS.slice(currentTierIndex + 1);
  const confirmingTier = PRECHECK_TIERS.find((t) => t.id === upgradeTarget) ?? null;

  return (
    <div className="sub-block">
      <h2 className="sub-block-title">Pré-consultas (PreCheck)</h2>

      <div className="pc-usage-row">
        <span className="pc-usage-label">Plano</span>
        <span className="pc-usage-value">{billingPlanLabel(usage.plan)}</span>
      </div>
      <div className="pc-usage-row">
        <span className="pc-usage-label">Pré-consultas incluídas por mês</span>
        <span className="pc-usage-value">{usage.quota}</span>
      </div>

      <div className="pc-progress-wrap">
        <div
          className="pc-progress-track"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Pré-consultas usadas neste período"
        >
          <div
            className={`pc-progress-fill${pct >= 100 ? " pc-progress-full" : ""}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="pc-progress-caption">
          <span>
            {usage.used} de {usage.quota} usadas neste período
          </span>
          <span>{pct}%</span>
        </div>
      </div>

      {usage.topup_credits > 0 && (
        <div className="pc-credits">
          {usage.topup_credits}{" "}
          {usage.topup_credits === 1 ? "pré-consulta extra disponível" : "pré-consultas extras disponíveis"}
          {usage.topup_expires_at && <> · expiram em {formatDatePtBR(usage.topup_expires_at)}</>}
        </div>
      )}

      <div className="pc-usage-row" style={{ marginTop: 10 }}>
        <span className="pc-usage-label">Pré-consultas disponíveis</span>
        <span className="pc-usage-value">{usage.remaining}</span>
      </div>

      <div className="pc-spend">
        Valor gasto com pré-consultas extras: {spendLabel} ({usage.spend.topup_count}{" "}
        {pluralize(usage.spend.topup_count, "compra")})
        <br />
        A mensalidade é cobrada via assinatura — veja em Gerenciar assinatura, abaixo.
      </div>

      <div className="pc-actions">
        <div className="pc-qty">
          <label className="pc-qty-label" htmlFor="pc-topup-quantity">
            Quantas pré-consultas?
          </label>
          <input
            id="pc-topup-quantity"
            className="pc-qty-input"
            type="number"
            inputMode="numeric"
            min={TOPUP_MIN_QUANTITY}
            step={1}
            value={quantity}
            disabled={topupPending}
            aria-describedby="pc-topup-quantity-hint"
            onChange={(e) => {
              setQuantity(e.target.value);
              setTopupError(null);
            }}
            // Snap an empty/below-minimum field back to the minimum when the
            // user leaves it, so the CTA is never blocked by a stale value they
            // have already looked away from.
            onBlur={() => {
              const parsed = Number.parseInt(quantity, 10);
              if (!Number.isFinite(parsed) || parsed < TOPUP_MIN_QUANTITY) {
                setQuantity(String(TOPUP_MIN_QUANTITY));
                setTopupError(null);
              }
            }}
          />
        </div>

        <button
          type="button"
          className="btn btn--outline btn--sm"
          onClick={handleTopup}
          disabled={topupPending || !quantityValid}
        >
          <BrandIcon name="plus" />
          {topupPending ? "Abrindo…" : "Comprar mais pré-consultas"}
        </button>

        {upgradeTarget === null &&
          upgradeTargets.map((tier) => (
            <button
              key={tier.id}
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => setUpgradeTarget(tier.id)}
              disabled={upgradePending}
            >
              <BrandIcon name="arrowR" />
              Mudar para o plano {tier.label}
            </button>
          ))}
      </div>

      <p id="pc-topup-quantity-hint" className="pc-qty-hint">
        Mínimo de {TOPUP_MIN_QUANTITY} pré-consultas por compra. Elas valem até o fim do
        período atual e o valor total aparece na tela de pagamento.
      </p>

      {topupError && (
        <p role="alert" className="portal-alert">
          {topupError}
        </p>
      )}

      {confirmingTier && (
        <div className="pc-confirm">
          <p style={{ margin: 0 }}>
            Deseja mudar para o plano PreCheck {confirmingTier.label}? A cobrança inicia um
            novo ciclo e desconta o valor dos dias restantes do ciclo atual. A nova cota
            será liberada após a confirmação do pagamento.
          </p>
          <div className="pc-confirm-actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => handleUpgrade(confirmingTier.id, confirmingTier.label)}
              disabled={upgradePending}
            >
              {upgradePending ? "Confirmando…" : "Confirmar mudança de plano"}
            </button>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => setUpgradeTarget(null)}
              disabled={upgradePending}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {upgradeError && (
        <p role="alert" className="portal-alert">
          {upgradeError}
        </p>
      )}
      {upgradeNotice && (
        <p role="status" className="pc-notice">
          Plano alterado. Seu plano agora é {billingPlanLabel(usage.plan)}.
        </p>
      )}
    </div>
  );
}
