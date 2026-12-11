"use client";

// PendingPaymentNotice — a payment did not go through, and why (TASK-115; owner, 2026-12-11).
// - The first charge of a new subscription was declined, needs bank confirmation or is still
//   processing: what happened, Stripe's hosted payment page and until when it can be paid.
// - The 23 h to pay a first charge ran out: the purchase was canceled, nothing was charged.
// - A renewal was not paid: what happened, and that "Gerenciar assinatura" (below) fixes it.
// Renders nothing when every payment is fine, and also on any failure to find out
// (getPaymentNotice resolves null).

import { useEffect, useState } from "react";
import Link from "next/link";
import { getPaymentNotice, type Session } from "@/lib/manage-api";
import { formatPaymentDeadline, pollPendingPayment, type PaymentNotice } from "@/lib/pending-payment";
import { paymentProblemCopy } from "@/lib/payment-problem";

export function PendingPaymentNotice({ session }: { session: Session }) {
  const [notice, setNotice] = useState<PaymentNotice | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Set by the checkout's success_url, forwarded here by /app.
    const fromCheckout = new URLSearchParams(window.location.search).get("checkout") === "success";
    void pollPendingPayment(() => getPaymentNotice(session), {
      fromCheckout,
      cancelled: () => cancelled,
      isFound: (found) => Boolean(found?.pending),
    }).then((found) => {
      if (!cancelled) setNotice(found);
    });
    return () => {
      cancelled = true;
    };
    // Refetch only if the token identity changes (mirrors PrecheckBillingSection).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token]);

  if (!notice) return null;
  const { pending, problem } = notice;

  if (pending) {
    const copy = paymentProblemCopy(pending.reason, "first_charge");
    const deadline = formatPaymentDeadline(pending.expiresAt);
    return (
      <div role="alert" className="pending-payment">
        <p className="pending-payment-title">{copy.title}</p>
        <p>
          {copy.body}{" "}
          {deadline && `Prazo: até ${deadline}. `}Depois do prazo a compra é cancelada e será preciso
          contratar de novo.
        </p>
        <a className="btn btn--primary" href={pending.url} target="_blank" rel="noopener noreferrer">
          {copy.action?.label ?? "Concluir pagamento"}
        </a>
      </div>
    );
  }

  if (!problem) return null;
  // No first charge left to pay: either the 23 h ran out, or a renewal was not paid.
  const copy = paymentProblemCopy(problem, problem === "expired" ? "first_charge" : "renewal");
  return (
    <div role="alert" className="pending-payment">
      <p className="pending-payment-title">{copy.title}</p>
      <p>{copy.body}</p>
      {copy.action?.href && (
        <Link className="btn btn--primary" href={copy.action.href}>
          {copy.action.label}
        </Link>
      )}
    </div>
  );
}
