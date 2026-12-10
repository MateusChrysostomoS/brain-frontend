// FunnelCards — the full-page single-card screens that /assinar and /cadastro
// show instead of their own content: still loading, no valid plan in the link,
// and the pre-launch waitlist (see _lib/launch.ts).

import Link from "next/link";
import { BrandHeader } from "./BrandHeader";
import { LaunchWaitlistForm } from "./LaunchWaitlistForm";
import "../checkout/checkout.css";

export function FunnelLoadingCard() {
  return (
    <>
      <BrandHeader />
      <main className="checkout-shell">
        <div className="card checkout-card">
          <div className="checkout-spinner" aria-hidden="true" />
          <p style={{ fontSize: 14.5, fontWeight: 600 }}>Carregando…</p>
        </div>
      </main>
    </>
  );
}

export function PlanNotFoundCard() {
  return (
    <>
      <BrandHeader />
      <main className="checkout-shell">
        <div className="card checkout-card">
          <span className="checkout-icon" aria-hidden="true">
            ⚠️
          </span>
          <h1 className="h-sec" style={{ fontSize: 22 }}>
            Plano não encontrado
          </h1>
          <p className="muted mt-s">
            O link usado para chegar aqui não trouxe um plano válido. Volte para a página de
            planos e tente novamente.
          </p>
          <div className="checkout-actions">
            <Link href="/#planos" className="btn btn--primary">
              Ver planos
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

// `planHint` is the gated catalog ids the link asked for — the same sales hint the
// waitlist modal sends from a card click.
export function LaunchWaitlistCard({ planHint }: { planHint: string }) {
  return (
    <>
      <BrandHeader />
      <main className="checkout-shell">
        <div className="card checkout-card">
          <h1 className="h-sec" style={{ fontSize: 22 }}>
            Estamos quase lá
          </h1>
          <p className="muted mt-s">
            Ainda estamos finalizando os últimos ajustes antes do lançamento. Deixe seu
            nome e e-mail e avisamos você assim que for possível contratar.
          </p>
          <div className="mt-m" style={{ textAlign: "left" }}>
            <LaunchWaitlistForm
              planHint={planHint}
              doneAction={
                <Link href="/#planos" className="btn btn--outline btn--block mt-m">
                  Ver planos
                </Link>
              }
            />
          </div>
        </div>
      </main>
    </>
  );
}
