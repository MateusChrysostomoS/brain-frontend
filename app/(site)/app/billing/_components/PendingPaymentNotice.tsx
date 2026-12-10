"use client";

// PendingPaymentNotice — the first charge of a new subscription was declined or the
// bank asked for a confirmation (TASK-115). Shows Stripe's hosted payment page and
// until when it can be paid. Renders nothing when there is nothing to pay, and also
// on any failure to find out (getPendingPayment resolves null).

import { useEffect, useState } from "react";
import { getPendingPayment, type Session } from "@/lib/manage-api";
import { formatPaymentDeadline, pollPendingPayment, type PendingPayment } from "@/lib/pending-payment";

export function PendingPaymentNotice({ session }: { session: Session }) {
  const [pending, setPending] = useState<PendingPayment | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Set by the checkout's success_url, forwarded here by /app.
    const fromCheckout = new URLSearchParams(window.location.search).get("checkout") === "success";
    void pollPendingPayment(() => getPendingPayment(session), {
      fromCheckout,
      cancelled: () => cancelled,
    }).then((found) => {
      if (!cancelled) setPending(found);
    });
    return () => {
      cancelled = true;
    };
    // Refetch only if the token identity changes (mirrors PrecheckBillingSection).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token]);

  if (!pending) return null;
  const deadline = formatPaymentDeadline(pending.expiresAt);

  return (
    <div role="alert" className="pending-payment">
      <p className="pending-payment-title">O pagamento ainda não foi concluído</p>
      <p>
        O banco recusou o cartão ou pediu uma confirmação.{" "}
        {deadline && `Conclua até ${deadline}. `}Depois do prazo a compra é cancelada e será preciso
        contratar de novo.
      </p>
      <a className="btn btn--primary" href={pending.url} target="_blank" rel="noopener noreferrer">
        Concluir pagamento
      </a>
    </div>
  );
}
