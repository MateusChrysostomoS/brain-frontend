import { describe, expect, it } from "vitest";
import type { Offer } from "@/lib/offer-routing";
import { assinarView } from "../view";

const OFFER: Offer = { plan: "precheck_basic", catalogIds: ["precheck_basic"] };

describe("assinarView", () => {
  it.each([
    [{ offer: OFFER, gated: true,  signedIn: true  }, "planos"],
    [{ offer: null,  gated: false, signedIn: false }, "invalid"],
    [{ offer: OFFER, gated: true,  signedIn: false }, "waitlist"],
    [{ offer: OFFER, gated: false, signedIn: false }, "question"],
  ])("assinarView(%j) = %s", (input, view) => expect(assinarView(input)).toBe(view));

  it("sends a signed-in visitor to the plans page even without a valid offer", () => {
    expect(assinarView({ offer: null, gated: false, signedIn: true })).toBe("planos");
  });
});
