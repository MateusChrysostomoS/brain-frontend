"use client";

// PrecheckBillingSection — the PreCheck column of /app/billing (TASK-119).
//
// What the clinic can still use (pré-consultas left in the plan this month + purchased
// credits), and the two things it can do about it:
//   - buy avulso pré-consultas (POST /billing/precheck/topup -> Stripe Checkout). The
//     price per unit, the smallest and the largest purchase all come from the server
//     (GET /billing/precheck/usage), so the total shown is the total charged. Credits
//     NEVER expire: the plan's monthly pré-consultas are used first, a credit only after
//     they run out, and what is left stays for the following months.
//   - move to a higher PreCheck plan (POST /billing/precheck/upgrade), in two steps.
//
// Owns its own fetch (getPrecheckBillingUsage never throws — it resolves null), so a
// hiccup here can never break the rest of the billing page.

import Link from "next/link";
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
import { formatDayMonth } from "@/lib/billing-products";
import { BILLING_PRECHECK_ANCHOR } from "@/lib/portal-notices";
import { precheckUpgradeErrorMessage } from "@/lib/add-product";
import { clearSession, isSessionExpired } from "../../../_components/usePortalGuard";
import { BrandIcon } from "../../../_components/BrandIcon";
import { PreCheckWordmark } from "../../../_components/PreCheckWordmark";
import { pluralize } from "../../_components/format";
import { PeriodResetNote } from "./PeriodResetNote";

type PrecheckBillingSectionProps = {
  session: Session;
};

// The PreCheck tiers, smallest quota first — mirrors brain-api's
// `catalog.PRECHECK_TIER_PLAN_IDS`, which validates the target of the upgrade. The server
// is the authority; this only decides what to OFFER.
const PRECHECK_TIERS: readonly { id: PrecheckTierPlanId; label: string }[] = [
  { id: "precheck_start", label: "Inicial" },
  { id: "precheck_basic", label: "Básico" },
  { id: "precheck_advanced", label: "Avançado" },
];

// How the page came back from Stripe Checkout (brain-api PRECHECK_TOPUP_*_URL).
type TopupReturn = "ok" | "cancelada" | null;

function readTopupReturn(): TopupReturn {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("recarga");
  return value === "ok" || value === "cancelada" ? value : null;
}

const pre = (count: number) => (count === 1 ? "pré-consulta" : "pré-consultas");

export function PrecheckBillingSection({ session }: PrecheckBillingSectionProps) {
  const [usage, setUsage] = useState<PrecheckBillingUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [topupReturn, setTopupReturn] = useState<TopupReturn>(null);

  // --- Buying avulso pré-consultas ---
  // Held as a STRING so the field can be empty while being retyped; parsed on use.
  const [quantity, setQuantity] = useState("10");
  const [topupPending, setTopupPending] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);

  // --- Moving to a higher plan (two steps: confirm, then submit) ---
  const [upgradeTarget, setUpgradeTarget] = useState<PrecheckTierPlanId | null>(null);
  const [upgradePending, setUpgradePending] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeNotice, setUpgradeNotice] = useState(false);

  const load = useCallback(
    () =>
      getPrecheckBillingUsage(session).then((data) => {
        // A failed re-read keeps the numbers already on screen.
        setUsage((current) => data ?? current);
        setLoading(false);
      }),
    [session],
  );

  useEffect(() => {
    void load();
    const returned = readTopupReturn();
    setTopupReturn(returned);
    if (returned !== "ok") return;
    // The payment confirmation reaches the server a few seconds after the redirect:
    // read again until the new credits show.
    const timers = [2500, 7000, 15000].map((ms) => window.setTimeout(() => void load(), ms));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
    // Refetch only if the token identity actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token]);

  function handleSessionExpiry(e: unknown): boolean {
    if (!isSessionExpired(e)) return false;
    clearSession();
    window.location.assign("/login");
    return true;
  }

  const minQuantity = Math.max(1, usage?.topup_min_quantity ?? 1);
  const maxQuantity = usage?.topup_max_quantity ?? 1000;
  const parsedQuantity = Number.parseInt(quantity, 10);
  const quantityValid =
    Number.isFinite(parsedQuantity) && parsedQuantity >= minQuantity && parsedQuantity <= maxQuantity;

  function stepQuantity(delta: number) {
    const base = Number.isFinite(parsedQuantity) ? parsedQuantity : minQuantity;
    setQuantity(String(Math.min(maxQuantity, Math.max(minQuantity, base + delta))));
    setTopupError(null);
  }

  async function handleTopup() {
    setTopupError(null);
    if (!quantityValid) {
      setTopupError(
        `Escolha de ${minQuantity} a ${maxQuantity.toLocaleString("pt-BR")} pré-consultas por compra.`,
      );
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
          ? "O pagamento ainda não está configurado. Fale com a Brain."
          : status === 409
            ? "O plano atual da clínica não permite comprar pré-consultas avulsas."
            : status === 403 && detail === "test_tenant_billing_disabled"
              ? "Esta clínica está fora da cobrança da Brain: a compra pelo site está desativada."
              : status === 403
                ? "Só quem administra a clínica pode comprar pré-consultas."
              : status === 422 && detail === "quantity_below_minimum"
                ? `A compra mínima é de ${minQuantity} ${pre(minQuantity)}.`
                : status === 422
                  ? "Quantidade acima do máximo por compra. Reduza e tente de novo."
                  : "Não foi possível abrir o pagamento agora. Tente de novo.",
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
      setUpgradeError(precheckUpgradeErrorMessage(status, detail, targetLabel));
    } finally {
      setUpgradePending(false);
    }
  }

  const header = (
    <header className="product-head">
      <PreCheckWordmark size={24} />
      {usage?.precheck_enabled && <span className="product-plan">{billingPlanLabel(usage.plan)}</span>}
    </header>
  );

  if (loading) {
    return (
      <section className="product-col product-col--precheck" aria-busy="true">
        {header}
        <p className="product-loading">Carregando as pré-consultas…</p>
      </section>
    );
  }
  if (usage && !usage.precheck_enabled) {
    // The server answered: PreCheck is switched on, but the clinic has no PreCheck plan
    // (e.g. turned on by the Brain team). Not a loading failure — say what is missing.
    return (
      <section className="product-col product-col--precheck">
        {header}
        <p className="product-loading">
          O PreCheck está ligado nesta clínica, mas ela ainda não tem um plano de pré-consultas.
          Com um plano, o saldo do mês e a compra de pré-consultas avulsas aparecem aqui.
        </p>
        <Link className="sub-summary-link" href="/app/planos">
          Ver planos do PreCheck
        </Link>
      </section>
    );
  }
  if (!usage) {
    return (
      <section className="product-col product-col--precheck">
        {header}
        <p className="product-loading">
          Não foi possível carregar as pré-consultas agora. Atualize a página para tentar de novo.
        </p>
      </section>
    );
  }

  const planRemaining = usage.plan_remaining ?? Math.max(0, usage.quota - usage.used);
  const usedOfPlan = Math.min(usage.used, usage.quota);
  const pct = usage.quota > 0 ? Math.min(100, Math.round((usedOfPlan / usage.quota) * 100)) : 0;
  const exhausted = usage.enforced && usage.remaining <= 0;
  const unitCents = usage.topup_unit_amount_cents ?? 0;
  const renewsOn = formatDayMonth(usage.window_end);

  // Only tiers ABOVE the current one become a button; a downgrade is a conversation.
  const currentTierIndex = PRECHECK_TIERS.findIndex((t) => t.id === usage.plan);
  const upgradeTargets = currentTierIndex < 0 ? [] : PRECHECK_TIERS.slice(currentTierIndex + 1);
  const confirmingTier = PRECHECK_TIERS.find((t) => t.id === upgradeTarget) ?? null;

  return (
    <section className="product-col product-col--precheck">
      {header}

      {topupReturn === "ok" && (
        <p role="status" className="product-note product-note--ok">
          Pagamento recebido. As pré-consultas compradas aparecem aqui em alguns segundos.
        </p>
      )}
      {topupReturn === "cancelada" && (
        <p role="status" className="product-note">
          A compra não foi concluída e nada foi cobrado.
        </p>
      )}

      <PeriodResetNote
        product="precheck"
        periodStart={usage.window_start}
        text={`Novo mês desde ${formatDayMonth(usage.window_start)}: as ${usage.quota} pré-consultas do plano voltaram. Os créditos comprados continuam os mesmos.`}
      />

      <div className="product-figure">
        <span className="product-figure-value">{usage.remaining.toLocaleString("pt-BR")}</span>
        <span className="product-figure-label">
          {pre(usage.remaining)} {usage.remaining === 1 ? "disponível" : "disponíveis"}
        </span>
      </div>

      {exhausted && (
        <p role="alert" className="product-note product-note--urgent">
          As pré-consultas acabaram: novos pacientes não conseguem fazer a pré-consulta.
          {renewsOn && ` As do plano voltam em ${renewsOn}.`} Compre avulsas abaixo para liberar agora.
        </p>
      )}

      <dl className="product-rows">
        <div className="product-row">
          <dt>Usadas do plano neste mês</dt>
          <dd>
            {usedOfPlan} de {usage.quota}
          </dd>
        </div>
        <div
          className="pc-progress-track"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Pré-consultas do plano usadas neste mês"
        >
          <div className={`pc-progress-fill${pct >= 100 ? " pc-progress-full" : ""}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="product-caption">
          {planRemaining === 0 ? "As do plano acabaram." : planRemaining === 1 ? "Resta 1 do plano." : `Restam ${planRemaining} do plano.`}
          {renewsOn && ` Voltam a ${usage.quota} em ${renewsOn}.`}
        </p>
        <div className="product-row">
          <dt>Créditos comprados</dt>
          <dd>{usage.topup_credits.toLocaleString("pt-BR")}</dd>
        </div>
        <p className="product-caption">
          Não vencem. Só são usados depois que as pré-consultas do plano acabam.
        </p>
      </dl>

      {/* --- Buy avulso pré-consultas --- */}
      <div id={BILLING_PRECHECK_ANCHOR} className={`topup${exhausted ? " topup--urgent" : ""}`}>
        <h3 className="topup-title">Comprar pré-consultas avulsas</h3>
        <div className="topup-row">
          <div className="topup-stepper">
            <button
              type="button"
              className="topup-step"
              aria-label="Diminuir a quantidade"
              onClick={() => stepQuantity(-1)}
              disabled={topupPending || !Number.isFinite(parsedQuantity) || parsedQuantity <= minQuantity}
            >
              −
            </button>
            <input
              id="pc-topup-quantity"
              className="topup-input"
              type="number"
              inputMode="numeric"
              min={minQuantity}
              max={maxQuantity}
              step={1}
              value={quantity}
              disabled={topupPending}
              aria-label="Quantidade de pré-consultas"
              aria-describedby="pc-topup-hint"
              onChange={(e) => {
                setQuantity(e.target.value);
                setTopupError(null);
              }}
              // An empty or out-of-bounds field goes back inside them when left.
              onBlur={() => {
                const parsed = Number.parseInt(quantity, 10);
                if (!Number.isFinite(parsed) || parsed < minQuantity) setQuantity(String(minQuantity));
                else if (parsed > maxQuantity) setQuantity(String(maxQuantity));
              }}
            />
            <button
              type="button"
              className="topup-step"
              aria-label="Aumentar a quantidade"
              onClick={() => stepQuantity(1)}
              disabled={topupPending || (Number.isFinite(parsedQuantity) && parsedQuantity >= maxQuantity)}
            >
              +
            </button>
          </div>
          {unitCents > 0 && quantityValid && (
            <p className="topup-total" aria-live="polite">
              {parsedQuantity} × {formatBRLFromCents(unitCents)} ={" "}
              <strong>{formatBRLFromCents(parsedQuantity * unitCents)}</strong>
            </p>
          )}
        </div>
        <button
          type="button"
          className={`btn btn--sm ${exhausted ? "btn--primary" : "btn--outline"}`}
          onClick={handleTopup}
          disabled={topupPending || !quantityValid}
        >
          <BrandIcon name="plus" />
          {topupPending
            ? "Abrindo o pagamento…"
            : quantityValid
              ? `Comprar ${parsedQuantity} ${pre(parsedQuantity)}`
              : "Comprar pré-consultas"}
        </button>
        <p id="pc-topup-hint" className="product-caption">
          {unitCents > 0 && `${formatBRLFromCents(unitCents)} cada. `}Pagamento único, fora da mensalidade.
          O que você comprar fica guardado até ser usado.
        </p>
        {topupError && (
          <p role="alert" className="portal-alert">
            {topupError}
          </p>
        )}
        {usage.spend.topup_count > 0 && (
          <p className="product-caption">
            Neste mês: {usage.spend.topup_count} {pluralize(usage.spend.topup_count, "compra")},{" "}
            {formatBRLFromCents(usage.spend.topup_cents)}.
          </p>
        )}
      </div>

      {/* --- Move to a higher plan --- */}
      {upgradeTargets.length > 0 && upgradeTarget === null && (
        <div className="product-upgrade">
          <span className="product-caption">Precisa de mais todo mês?</span>
          {upgradeTargets.map((tier) => (
            <button
              key={tier.id}
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setUpgradeTarget(tier.id)}
              disabled={upgradePending}
            >
              Mudar para o plano {tier.label}
            </button>
          ))}
        </div>
      )}
      {confirmingTier && (
        <div className="pc-confirm">
          <p style={{ margin: 0 }}>
            Mudar para o plano PreCheck {confirmingTier.label}? A cobrança inicia um novo ciclo e desconta o
            valor dos dias restantes do ciclo atual. As pré-consultas do novo plano são liberadas depois da
            confirmação do pagamento.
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
    </section>
  );
}
