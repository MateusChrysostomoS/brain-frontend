import { describe, expect, it } from "vitest";
import {
  PAYMENT_PROBLEMS,
  paymentProblemCopy,
  readPaymentProblem,
  type PaymentProblem,
  type PaymentStage,
} from "../payment-problem";

const STAGES: PaymentStage[] = ["first_charge", "renewal", "signup"];

describe("readPaymentProblem", () => {
  it.each(PAYMENT_PROBLEMS)("keeps the known code %s", (code) => {
    expect(readPaymentProblem(code)).toBe(code);
  });

  it.each([null, undefined, "", "insufficient_funds", "Your card was declined.", 3, {}])(
    "drops anything else (%s)",
    (value) => {
      expect(readPaymentProblem(value)).toBeNull();
    },
  );
});

describe("paymentProblemCopy", () => {
  const cases: Array<[PaymentProblem, RegExp, RegExp]> = [
    ["card_declined", /recusou o cartão/, /outro cartão/],
    ["authentication_required", /pediu uma confirmação/, /confirme/i],
    ["processing", /em análise/, /aprovar/],
    ["expired", /prazo/, /contrate de novo/],
  ];

  it.each(cases)("first charge, %s: says what happened and what to do", (problem, what, next) => {
    const copy = paymentProblemCopy(problem, "first_charge");
    expect(copy.title).toMatch(what);
    expect(`${copy.title} ${copy.body}`).toMatch(next);
  });

  it("an expired purchase says nothing was charged", () => {
    expect(paymentProblemCopy("expired", "first_charge").body).toMatch(/Nada foi cobrado/);
  });

  it.each(["card_declined", "authentication_required"] as const)(
    "a renewal that was not paid (%s) points at Gerenciar assinatura",
    (problem) => {
      const copy = paymentProblemCopy(problem, "renewal");
      expect(copy.title).toMatch(/renovação/i);
      expect(copy.body).toMatch(/Gerenciar assinatura/);
    },
  );

  it("an unknown reason still says what to do, without guessing", () => {
    for (const stage of STAGES) {
      const copy = paymentProblemCopy(null, stage);
      expect(copy.title).not.toBe("");
      expect(copy.body).not.toBe("");
    }
  });

  it("never says 'Algo deu errado'", () => {
    for (const stage of STAGES) {
      for (const problem of [...PAYMENT_PROBLEMS, null]) {
        const copy = paymentProblemCopy(problem, stage);
        expect(`${copy.title} ${copy.body}`).not.toMatch(/algo deu errado/i);
      }
    }
  });

  it("the new-signup page sends a payment it can still finish to the billing screen", () => {
    expect(paymentProblemCopy("card_declined", "signup").action).toEqual({
      label: "Pagar com outro cartão",
      href: "/app/billing",
    });
    expect(paymentProblemCopy("expired", "signup").action?.href).toBe("/app/planos");
  });
});
