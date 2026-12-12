"use client";

// PeriodResetNote — a quiet "the month started over" note (TASK-119). Shown during the
// first days of a period and until the person closes it; the period it was closed for is
// remembered in this browser, so it comes back once with the next period. Not an alert:
// nothing is wrong, the numbers above simply went back to their start.

import { useEffect, useState } from "react";
import { isPeriodFresh, type BillingProduct } from "@/lib/billing-products";

type PeriodResetNoteProps = {
  product: BillingProduct;
  periodStart: string | null;
  text: string;
};

const storageKey = (product: BillingProduct) => `brain.billing.period-note.${product}`;

export function PeriodResetNote({ product, periodStart, text }: PeriodResetNoteProps) {
  // Decided after mount: the server render and the first client render agree on "hidden".
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isPeriodFresh(periodStart, new Date())) return setVisible(false);
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(storageKey(product));
    } catch {
      // Storage blocked: the note simply shows on each visit of these first days.
    }
    setVisible(seen !== periodStart);
  }, [product, periodStart]);

  if (!visible || !periodStart) return null;

  function dismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(storageKey(product), periodStart ?? "");
    } catch {
      // Nothing to remember it with; closing still hides it for this visit.
    }
  }

  return (
    <div role="status" className="product-note product-note--reset">
      <span>{text}</span>
      <button type="button" className="product-note-close" onClick={dismiss} aria-label="Fechar este aviso">
        Entendi
      </button>
    </div>
  );
}
