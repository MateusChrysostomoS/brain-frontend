// view.ts — which screen /assinar shows once the session probe has answered. Pure,
// so the precedence is testable without a DOM.

import type { Offer } from "@/lib/offer-routing";

export type AssinarView = "planos" | "invalid" | "waitlist" | "question";

export function assinarView(input: {
  offer: Offer | null;
  gated: boolean;
  signedIn: boolean;
}): AssinarView {
  // A logged-in visitor never sees the question, whatever the link carried.
  if (input.signedIn) return "planos";
  if (!input.offer) return "invalid";
  if (input.gated) return "waitlist";
  return "question";
}
