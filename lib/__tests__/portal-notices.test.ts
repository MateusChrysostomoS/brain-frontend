import { describe, expect, it } from "vitest";

import type { PortalNoticeWire } from "../manage-api";
import { BILLING_PRECHECK_ANCHOR, portalNoticeCopy, portalNotices } from "../portal-notices";

const wire = (over: Partial<PortalNoticeWire> = {}): PortalNoticeWire => ({
  code: "precheck_credits_exhausted", level: "urgent", params: {}, title: null, body: null, ...over,
});
const manager = { canBuy: true, billingHref: "/app/billing?vinculo=a" };
const staff = { canBuy: false, billingHref: "/app/billing?vinculo=a" };

describe("portalNoticeCopy", () => {
  it("sends who can pay straight to the purchase", () => {
    const notice = portalNoticeCopy(wire({ params: { renews_at: "2027-01-01T15:00:00Z" } }), manager);
    expect(notice?.tone).toBe("urgent");
    expect(notice?.body).toContain("voltam em 01/01");
    expect(notice?.action).toEqual({
      label: "Comprar pré-consultas",
      href: `/app/billing?vinculo=a#${BILLING_PRECHECK_ANCHOR}`,
    });
  });

  it("tells who cannot pay to ask the clinic's administrator, with no button", () => {
    const notice = portalNoticeCopy(wire(), staff);
    expect(notice?.action).toBeUndefined();
    expect(notice?.body).toContain("peça a quem administra a clínica");
    expect(notice?.body).toContain("no próximo mês");
  });

  it("shows an operator message with the words the server sent", () => {
    const notice = portalNoticeCopy(
      wire({ code: "operator_message", level: "info", title: "Manutenção", body: "Hoje às 22h." }),
      staff,
    );
    expect(notice).toEqual({ code: "operator_message", tone: "info", title: "Manutenção", body: "Hoje às 22h." });
  });

  it("drops an empty operator message and a code this site does not know", () => {
    expect(portalNoticeCopy(wire({ code: "operator_message" }), staff)).toBeNull();
    expect(portalNoticeCopy(wire({ code: "something_new" }), manager)).toBeNull();
  });
});

describe("portalNotices", () => {
  it("keeps the server's order and leaves unknown codes out", () => {
    const list = portalNotices(
      [wire({ code: "operator_message", title: "A", body: "B" }), wire({ code: "x" }), wire()],
      manager,
    );
    expect(list.map((n) => n.code)).toEqual(["operator_message", "precheck_credits_exhausted"]);
  });
});
