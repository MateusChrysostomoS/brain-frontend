// pending-payment.ts — pure logic of the "your payment was not completed" notice on
// /app/billing (TASK-115). No React, no window: the node-environment vitest covers it.

import type { PaymentProblem } from "./payment-problem";

// `reason`: why the first charge is unpaid (lib/payment-problem.ts), null when unknown.
export type PendingPayment = { url: string; expiresAt: string; reason: PaymentProblem | null };

// GET /billing/pending-payment: the first charge left to pay, and `problem` — why the
// clinic's last payment did not go through (also a renewal, or an expired purchase).
export type PaymentNotice = { pending: PendingPayment | null; problem: PaymentProblem | null };

// A buyer coming back from the card page can arrive before Stripe's event reached
// brain-api, so that one arrival asks a few more times. Everyone else asks once.
const TRIES_AFTER_CHECKOUT = 10;
const WAIT_MS = 3000;

export async function pollPendingPayment<T>(
  read: () => Promise<T | null>,
  options: {
    fromCheckout: boolean;
    wait?: (ms: number) => Promise<void>;
    cancelled?: () => boolean;
    // What counts as "found" (default: any answer). Stops asking once true.
    isFound?: (value: T | null) => boolean;
  },
): Promise<T | null> {
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const isFound = options.isFound ?? ((value: T | null) => Boolean(value));
  const tries = options.fromCheckout ? TRIES_AFTER_CHECKOUT : 1;
  for (let attempt = 1; ; attempt++) {
    const found = await read();
    if (isFound(found) || attempt >= tries) return found;
    await wait(WAIT_MS);
    if (options.cancelled?.()) return null;
  }
}

// "2026-12-11T12:30:00Z" -> "11/12 às 09:30", in Brasília time.
export function formatPaymentDeadline(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...options }).format(date);
  return `${part({ day: "2-digit", month: "2-digit" })} às ${part({ hour: "2-digit", minute: "2-digit" })}`;
}
