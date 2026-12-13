// TASK-120: the payment marks next to a clinic's name in /admin/tenants.
// "$" = the clinic pays for real (live Stripe subscription, not in the never-pays list).
// One discount mark per coupon on that subscription, showing how much it takes off.

import type { AdminDiscount, AdminTenant } from "@/lib/manage-api";

export type PaymentMark = {
  // Short text inside the badge, e.g. "$" or "−R$ 49,99".
  label: string;
  // Tooltip / accessible description.
  title: string;
};

const DURATION_TEXT: Record<string, string> = {
  forever: "todo mês",
  once: "só na primeira cobrança",
  repeating: "por alguns meses",
};

function formatMoney(cents: number, currency: string | null): string {
  const code = (currency || "brl").toUpperCase();
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: code }).format(
      cents / 100,
    );
  } catch {
    return `${(cents / 100).toFixed(2)} ${code}`;
  }
}

// "−R$ 49,99" / "−20%"; null when the coupon carries neither amount.
export function describeDiscount(d: AdminDiscount): PaymentMark | null {
  let amount: string;
  if (typeof d.amount_off === "number") {
    amount = formatMoney(d.amount_off, d.currency);
  } else if (typeof d.percent_off === "number") {
    amount = `${d.percent_off.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  } else {
    return null;
  }
  const when = d.duration ? DURATION_TEXT[d.duration] : undefined;
  return {
    label: `−${amount}`,
    title: `Desconto de ${amount}${when ? ` (${when})` : ""}`,
  };
}

// The marks for one row, in display order: "$" first, then each discount.
// A clinic that is not paying gets no mark at all (its discounts are never sent anyway).
export function paymentMarks(t: AdminTenant): PaymentMark[] {
  if (!t.paying) return [];
  const marks: PaymentMark[] = [
    { label: "$", title: "Pagando de verdade (assinatura ativa no Stripe)" },
  ];
  for (const d of t.discounts ?? []) {
    const mark = describeDiscount(d);
    if (mark) marks.push(mark);
  }
  return marks;
}
