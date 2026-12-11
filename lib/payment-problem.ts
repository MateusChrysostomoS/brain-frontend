// payment-problem.ts — why a payment did not go through, in plain words (owner, 2026-12-11:
// "every payment error tells the clinic directly what is happening").
//
// brain-api sends only a small code (GET /billing/pending-payment `pending.reason` and
// `problem`; GET /public/onboarding-status `reason`), never Stripe's own text or anything
// about the card. This module keeps the codes it knows and turns each into the copy the
// clinic reads. Pure: no React, no window.

export const PAYMENT_PROBLEMS = [
  "card_declined",
  "authentication_required",
  "processing",
  "expired",
] as const;

export type PaymentProblem = (typeof PAYMENT_PROBLEMS)[number];

// Where the clinic reads it: the billing notice of a new subscription's first charge, the
// billing notice of a renewal that was not paid, or the page Stripe sends a new clinic
// back to after its first charge failed.
export type PaymentStage = "first_charge" | "renewal" | "signup";

export type PaymentProblemCopy = {
  title: string;
  body: string;
  // `href` only where the page has no payment link of its own to put behind the button.
  action: { label: string; href?: string } | null;
};

export function readPaymentProblem(value: unknown): PaymentProblem | null {
  return (PAYMENT_PROBLEMS as readonly unknown[]).includes(value) ? (value as PaymentProblem) : null;
}

const EXPIRED: Omit<PaymentProblemCopy, "action"> = {
  title: "O prazo para pagar terminou",
  body:
    "O pagamento não foi concluído em 23 horas, então a compra foi cancelada. Nada foi cobrado. " +
    "Para usar o plano, contrate de novo.",
};

const FIRST_CHARGE: Record<PaymentProblem | "unknown", PaymentProblemCopy> = {
  card_declined: {
    title: "O banco recusou o cartão",
    body: "O pagamento da assinatura não foi aprovado. Pague com outro cartão na página de pagamento.",
    action: { label: "Pagar com outro cartão" },
  },
  authentication_required: {
    title: "O banco pediu uma confirmação",
    body:
      "O banco quer que você confirme esta compra, normalmente pelo aplicativo dele. Abra a página " +
      "de pagamento e confirme.",
    action: { label: "Confirmar pagamento" },
  },
  processing: {
    title: "O pagamento está em análise no banco",
    body:
      "Assim que o banco aprovar, a assinatura é ativada sozinha. Se ele recusar, você recebe um " +
      "e-mail para pagar de outro jeito.",
    action: { label: "Ver pagamento" },
  },
  expired: { ...EXPIRED, action: { label: "Ver planos", href: "/app/planos" } },
  unknown: {
    title: "O pagamento ainda não foi concluído",
    body: "O banco não aprovou o pagamento. Abra a página de pagamento para concluir.",
    action: { label: "Concluir pagamento" },
  },
};

const RENEWAL: Record<PaymentProblem | "unknown", PaymentProblemCopy> = {
  card_declined: {
    title: "A renovação não foi paga: o banco recusou o cartão",
    body: "Troque o cartão ou pague a fatura em aberto em “Gerenciar assinatura”.",
    action: null,
  },
  authentication_required: {
    title: "A renovação precisa da sua confirmação",
    body:
      "O banco pediu que você confirme o pagamento da renovação. Em “Gerenciar assinatura”, abra " +
      "a fatura em aberto e confirme.",
    action: null,
  },
  processing: {
    title: "A renovação está em análise no banco",
    body: "Assim que o banco aprovar, fica tudo em dia. Não é preciso fazer nada agora.",
    action: null,
  },
  expired: FIRST_CHARGE.expired,
  unknown: {
    title: "A renovação não foi paga",
    body: "Pague a fatura em aberto ou troque o cartão em “Gerenciar assinatura”.",
    action: null,
  },
};

// The new clinic is on a public page: the button takes it to its billing screen, where the
// payment notice (with Stripe's page) lives. The same link also went out by e-mail.
const SIGNUP: Record<PaymentProblem | "unknown", PaymentProblemCopy> = {
  card_declined: {
    title: FIRST_CHARGE.card_declined.title,
    body:
      "O pagamento da assinatura não foi aprovado. Pague com outro cartão em até 23 horas. " +
      "Também enviamos o link por e-mail.",
    action: { label: "Pagar com outro cartão", href: "/app/billing" },
  },
  authentication_required: {
    title: FIRST_CHARGE.authentication_required.title,
    body:
      "O banco quer que você confirme esta compra, normalmente pelo aplicativo dele. Confirme em " +
      "até 23 horas. Também enviamos o link por e-mail.",
    action: { label: "Confirmar pagamento", href: "/app/billing" },
  },
  processing: {
    title: FIRST_CHARGE.processing.title,
    body: FIRST_CHARGE.processing.body,
    action: { label: "Ver minha assinatura", href: "/app/billing" },
  },
  expired: FIRST_CHARGE.expired,
  unknown: {
    title: "Não conseguimos confirmar o pagamento",
    body:
      "Não encontramos um pagamento aprovado para esta compra. Se o valor foi cobrado no seu " +
      "cartão, fale com a nossa equipe informando o e-mail usado na compra.",
    action: { label: "Falar com a Brain", href: "/#contato" },
  },
};

const BY_STAGE: Record<PaymentStage, Record<PaymentProblem | "unknown", PaymentProblemCopy>> = {
  first_charge: FIRST_CHARGE,
  renewal: RENEWAL,
  signup: SIGNUP,
};

export function paymentProblemCopy(problem: PaymentProblem | null, stage: PaymentStage): PaymentProblemCopy {
  return BY_STAGE[stage][problem ?? "unknown"];
}
