// Pricing for the home page (#planos). Amounts, units, notes and bullets come from
// app/(site)/_lib/pricing.ts — the one place they live, shared with /cadastro.
// Every buy button is PlanCheckoutCta (checkout and the add-product dialog), except
// that a secretarIA-bearing card links to the contact form while the launch gate
// is closed.

import type { ReactNode } from "react";
import Link from "next/link";
import { PORTAL_LOGIN_HREF } from "@/lib/portal-login";
import { BrandIcon } from "@/app/(site)/_components/BrandIcon";
import { PlanCheckoutCta } from "@/app/(site)/_components/PlanCheckoutCta";
import { isPurchaseGated } from "@/app/(site)/_lib/launch";
import { PRICING, type PricingPlan } from "@/app/(site)/_lib/pricing";
import { PreCheckMark, SecretariaMark, SectionLabel, StatusTag } from "./brand";

function Plan({
  plan,
  name,
  badge,
  cta,
}: {
  plan: PricingPlan;
  name?: ReactNode;
  badge?: ReactNode;
  cta: ReactNode;
}) {
  return (
    <div className="mk-plan">
      <h4 className="mk-plan__name">
        {name ?? plan.name}
        {badge}
      </h4>
      <p className="mk-plan__tagline">{plan.tagline}</p>
      <p className={"mk-plan__price" + (plan.amount.startsWith("R$") ? "" : " mk-plan__price--text")}>
        <span className="mk-plan__amount">{plan.amount}</span>
        <span className="mk-plan__unit">{plan.unit}</span>
      </p>
      {plan.usageNote && <p className="mk-plan__usage">{plan.usageNote}</p>}
      {plan.discountNote && <span className="mk-tag mk-plan__discount">{plan.discountNote}</span>}
      <ul className="mk-plan__feats">
        {plan.features.map((f) => (
          <li key={f}>
            <BrandIcon name="check" />
            {f}
          </li>
        ))}
      </ul>
      {cta}
    </div>
  );
}

const tier = (name: string) => name.replace(/^PreCheck\s+/, "");

// "secretarIA Mensal" as the wordmark followed by "Mensal".
const secretariaName = (plan: PricingPlan) => (
  <span>
    <SecretariaMark /> {plan.name.replace(/^secretarIA\s+/, "")}
  </span>
);

type SecretariaOfferId = "secretaria_basico" | "secretaria_anual" | "complete_clinic_combo";

// Ready in the Portal (owner, 2026-11-06), but the self-service checkout is still
// gated: clinics that use the secretarIA are test clinics, created in the admin
// (owner, 2026-12-09). So while the gate is on the way in is the team, not a waitlist.
// Flipping PRODUCT_LAUNCHED restores the checkout button.
const secretariaCta = (id: SecretariaOfferId, label: string) =>
  isPurchaseGated([id]) ? (
    <a href="#contato" className="mk-btn mk-btn--primary mk-btn--block">
      Falar com a equipe
    </a>
  ) : (
    <PlanCheckoutCta plan={id} catalogIds={[id]} label={label} />
  );

export function Pricing() {
  const secretariaGated = isPurchaseGated(["secretaria_basico", "secretaria_anual", "complete_clinic_combo"]);

  return (
    <section id="planos" className="mk-section" aria-labelledby="planos-t">
      <div className="mk-wrap">
        <div className="mk-head">
          <SectionLabel>Planos</SectionLabel>
          <h2 id="planos-t" className="mk-h2">
            Preço claro, por produto.
          </h2>
          <p className="mk-lead">
            O PreCheck tem três faixas, pelo volume de pré-consultas do mês. A secretarIA tem plano
            mensal ou anual, mais R$ 5 por consulta marcada por ela.{" "}
            {secretariaGated
              ? "Para contratar a secretarIA, fale com a equipe."
              : "Tudo pode ser contratado aqui mesmo."}
          </p>
        </div>

        <div className="mk-pricing">
          <div>
            <div className="mk-plan-group__head">
              <h3 className="mk-plan-group__title">
                <PreCheckMark />
              </h3>
              <span className="mk-plan-group__hint">Mensal, por volume de pré-consultas</span>
            </div>
            <div className="mk-plans">
              <Plan
                plan={PRICING.precheckStart}
                name={tier(PRICING.precheckStart.name)}
                cta={
                  <PlanCheckoutCta
                    plan="precheck_start"
                    catalogIds={PRICING.precheckStart.catalogIds ?? []}
                    label="Contratar Start"
                  />
                }
              />
              <Plan
                plan={PRICING.precheck}
                name={tier(PRICING.precheck.name)}
                cta={
                  <PlanCheckoutCta
                    plan="precheck_basic"
                    catalogIds={PRICING.precheck.catalogIds ?? []}
                    label="Contratar Basic"
                  />
                }
              />
              <Plan
                plan={PRICING.precheckAdvanced}
                name={tier(PRICING.precheckAdvanced.name)}
                cta={
                  <PlanCheckoutCta
                    plan="precheck_advanced"
                    catalogIds={PRICING.precheckAdvanced.catalogIds ?? []}
                    label="Contratar Advanced"
                  />
                }
              />
            </div>
          </div>

          <div>
            <div className="mk-plan-group__head">
              <h3 className="mk-plan-group__title" style={{ fontSize: 18, fontWeight: 650 }}>
                secretarIA e pacote completo
              </h3>
            </div>
            <div className="mk-plans">
              <Plan
                plan={PRICING.secretaria}
                name={secretariaName(PRICING.secretaria)}
                badge={<StatusTag status="live" label="Disponível" />}
                cta={secretariaCta("secretaria_basico", "Contratar mensal")}
              />
              <Plan
                plan={PRICING.secretariaAnual}
                name={secretariaName(PRICING.secretariaAnual)}
                cta={secretariaCta("secretaria_anual", "Contratar anual")}
              />
              <Plan
                plan={PRICING.combo}
                cta={secretariaCta("complete_clinic_combo", "Contratar PreCheck + secretarIA")}
              />
            </div>
          </div>

          <div className="mk-pricing__foot">
            <span>
              Prefere conversar antes de contratar?{" "}
              <a href="#contato" className="mk-inline-link">
                Agende uma demonstração
              </a>
              .
            </span>
            <span>
              Já é cliente?{" "}
              <Link href={PORTAL_LOGIN_HREF} className="mk-inline-link">
                Entrar
              </Link>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
