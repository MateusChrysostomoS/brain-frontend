// portal-notices.ts — the words of the notices every screen shows (TASK-119).
//
// brain-api's GET /notices says WHAT happened (a code); this file says it in Portuguese
// for the codes this site knows. A code it does not know is dropped: a newer server can
// add notices without an older site printing an identifier. Only an operator message
// (`operator_message`) carries its own title and body. Pure: no React, no fetch.

import type { PortalNoticeWire } from "./manage-api";

export type PortalNotice = {
  code: string;
  tone: "urgent" | "info";
  title: string;
  body: string;
  // Where the person fixes it, when there is something to do.
  action?: { label: string; href: string };
};

export const BILLING_PRECHECK_ANCHOR = "pre-consultas";

function formatDay(iso: unknown): string | null {
  if (typeof iso !== "string") return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// `canBuy`: only who manages the clinic's subscription gets the button; everyone else is
// told who to ask. `billingHref`: the billing page of the clinic on screen.
export function portalNoticeCopy(
  wire: PortalNoticeWire,
  { canBuy, billingHref }: { canBuy: boolean; billingHref: string },
): PortalNotice | null {
  const tone = wire.level === "info" ? "info" : "urgent";
  switch (wire.code) {
    case "precheck_credits_exhausted": {
      const renews = formatDay(wire.params.renews_at);
      const renewal = renews
        ? `As pré-consultas do plano voltam em ${renews}.`
        : "As pré-consultas do plano voltam no próximo mês.";
      return {
        code: wire.code,
        tone,
        title: "As pré-consultas da clínica acabaram",
        body: canBuy
          ? `Novos pacientes não conseguem fazer a pré-consulta. ${renewal} Para liberar agora, compre pré-consultas avulsas: elas não vencem.`
          : `Novos pacientes não conseguem fazer a pré-consulta. ${renewal} Para liberar antes, peça a quem administra a clínica para comprar pré-consultas avulsas.`,
        action: canBuy
          ? { label: "Comprar pré-consultas", href: `${billingHref}#${BILLING_PRECHECK_ANCHOR}` }
          : undefined,
      };
    }
    case "operator_message": {
      if (!wire.title && !wire.body) return null;
      return { code: wire.code, tone, title: wire.title ?? "Aviso da Brain", body: wire.body ?? "" };
    }
    default:
      return null;
  }
}

export function portalNotices(
  wires: PortalNoticeWire[],
  options: { canBuy: boolean; billingHref: string },
): PortalNotice[] {
  return wires.flatMap((wire) => portalNoticeCopy(wire, options) ?? []);
}
