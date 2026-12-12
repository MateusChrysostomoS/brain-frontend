"use client";

// SecretariaBillingSection — the secretarIA column of /app/billing (TASK-118 plan, phase 3;
// built in TASK-119). How many appointments the secretarIA booked count for the next
// invoice, what each costs and what that adds up to. The numbers are brain-api's own
// ledger (GET /billing/secretaria/usage): an appointment counts only after its time has
// passed and it was not cancelled.
//
// Owns its own fetch (getSecretariaBillingUsage resolves null on any failure), so it can
// never break the rest of the billing page.

import { useEffect, useState } from "react";
import { getSecretariaBillingUsage, type SecretariaBillingUsage, type Session } from "@/lib/manage-api";
import { formatBRLFromCents } from "@/lib/currency";
import { formatDayMonth } from "@/lib/billing-products";
import type { PlanExplanationSection } from "@/lib/plan-explanation";
import { BrandIcon } from "../../../_components/BrandIcon";
import { SecretariaWordmark } from "../../../_components/SecretariaWordmark";
import { PeriodResetNote } from "./PeriodResetNote";

type SecretariaBillingSectionProps = {
  session: Session;
  // "Consultas marcadas pela secretarIA" and "Não é cobrado" (lib/plan-explanation.ts).
  rules: PlanExplanationSection[];
};

export function SecretariaBillingSection({ session, rules }: SecretariaBillingSectionProps) {
  const [usage, setUsage] = useState<SecretariaBillingUsage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void getSecretariaBillingUsage(session).then((data) => {
      if (cancelled) return;
      setUsage(data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // Refetch only if the token identity actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token]);

  const period = usage ? `${formatDayMonth(usage.period_start)} a ${formatDayMonth(usage.period_end)}` : "";

  return (
    <section className="product-col product-col--secretaria" aria-busy={loading}>
      <header className="product-head">
        <SecretariaWordmark size={24} />
      </header>

      {loading && <p className="product-loading">Carregando as consultas marcadas…</p>}
      {!loading && !usage && (
        <p className="product-loading">
          Não foi possível carregar a contagem de consultas agora. Atualize a página para tentar de novo.
        </p>
      )}

      {usage && (
        <>
          <PeriodResetNote
            product="secretaria"
            periodStart={usage.period_start}
            text={`Novo período desde ${formatDayMonth(usage.period_start)}: a contagem recomeçou do zero. As consultas do período anterior vêm na fatura deste mês.`}
          />

          <div className="product-figure">
            <span className="product-figure-value">{usage.counted.toLocaleString("pt-BR")}</span>
            <span className="product-figure-label">
              {usage.counted === 1 ? "consulta marcada" : "consultas marcadas"} pela secretarIA neste período
            </span>
          </div>

          <dl className="product-rows">
            <div className="product-row">
              <dt>Período</dt>
              <dd>{period}</dd>
            </div>
            {usage.billed ? (
              <>
                <div className="product-row">
                  <dt>Valor por consulta</dt>
                  <dd>{formatBRLFromCents(usage.unit_amount_cents)}</dd>
                </div>
                <div className="product-row product-row--total">
                  <dt>Entra na próxima fatura</dt>
                  <dd>{formatBRLFromCents(usage.estimated_amount_cents)}</dd>
                </div>
                <p className="product-caption">
                  Somado à mensalidade. Uma consulta entra na contagem depois do horário dela, se não foi
                  cancelada.
                </p>
              </>
            ) : (
              <p className="product-caption">Sua clínica não é cobrada por consulta marcada.</p>
            )}
          </dl>
        </>
      )}

      {rules.length > 0 && (
        <details className="product-rules">
          <summary>Como essa cobrança funciona</summary>
          {rules.map((section) => (
            <div key={section.title} className="charge-explainer">
              <h3 className="charge-explainer-title">{section.title}</h3>
              <ul className="tick-list">
                {section.lines.map((line) => (
                  <li key={line} className="ok">
                    <BrandIcon name="check" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
