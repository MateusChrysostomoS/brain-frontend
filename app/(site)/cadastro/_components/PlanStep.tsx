"use client";

// PlanStep — o PRIMEIRO card do /cadastro sempre que a família do plano tem mais
// de uma opção comprável: as faixas do PreCheck, ou a secretarIA mensal/anual.
//
// Antes deste passo o plano era o que o link trazia, e ninguém trazia escolha: a
// vitrine do PreCheck (/comecar) monta todo `checkoutHref` com
// `plan=precheck_basic` fixo, então quem chegava por lá — a maioria — assinava a
// faixa de entrada sem nunca ver que existia outra. O Advanced só era alcançável
// por quem entrasse pelo /#planos do Brain e clicasse no card certo.
//
// Vem ANTES do ContactStep por uma restrição do backend, não por gosto: o plano
// viaja no POST que cria a conta, e `PATCH /public/signup-intents/{id}` recusa
// trocá-lo depois (`plan_change_not_allowed`). Este é o último instante em que a
// escolha ainda é reversível sem refazer o cadastro — e é por isso que o botão
// "Voltar" do ContactStep some assim que o registro acontece.

import { StepHeading, StepActions } from "./WizardShell";
import { isPrecheckPlan, type PlanChoice } from "../lib/plans";

type PlanStepProps = {
  choices: PlanChoice[];
  selectedId: string;
  onSelect: (planId: string) => void;
  onNext: () => void;
};

// The choice means something different in each family: PreCheck tiers differ in
// monthly volume, the two secretarIA plans only in how the fixed price is paid.
const PRECHECK_HEADING = {
  title: "Escolha o seu plano.",
  desc: "Todas as faixas trazem o PreCheck completo — a diferença é quantas pré-consultas entram por mês.",
};
const SECRETARIA_HEADING = {
  title: "Como você quer pagar?",
  desc: "A secretarIA é a mesma nos dois planos: muda só se o valor fixo é pago por mês ou por ano.",
};

export function PlanStep({ choices, selectedId, onSelect, onNext }: PlanStepProps) {
  const heading = choices.some(isPrecheckPlan) ? PRECHECK_HEADING : SECRETARIA_HEADING;

  return (
    <div>
      {/* Copy do PreCheck sem contagem de propósito: "Os dois" virou mentira no dia
          em que a terceira faixa entrou (2026-09-03), e a lista aqui é montada por
          `planChoices` — quem escreve o número no texto assina um bug futuro. */}
      <StepHeading title={heading.title} desc={heading.desc} />

      <div className="cad-plan-list">
        {choices.map((c) => {
          const on = c.planId === selectedId;
          return (
            <label key={c.planId} className={`cad-plan-card${on ? " on" : ""}`}>
              <input
                type="radio"
                name="plano"
                value={c.planId}
                checked={on}
                onChange={() => onSelect(c.planId)}
              />
              <span className="cad-plan-radio" aria-hidden="true" />
              <span className="cad-plan-body">
                <span className="cad-plan-head">
                  <span className="cad-plan-name">{c.label}</span>
                  <span className="cad-plan-price">
                    {c.amount}
                    <span className="cad-plan-unit">{c.unit}</span>
                  </span>
                </span>
                {c.usageNote && <span className="cad-plan-usage">{c.usageNote}</span>}
                {c.discountNote && <span className="cad-plan-discount">{c.discountNote}</span>}
                <span className="cad-plan-tagline">{c.tagline}</span>
                <ul className="cad-plan-feats">
                  {c.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </span>
            </label>
          );
        })}
      </div>

      <StepActions onNext={onNext} nextLabel="Continuar" />
    </div>
  );
}
