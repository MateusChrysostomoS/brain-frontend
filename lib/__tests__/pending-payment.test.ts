import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkoutErrorMessage } from "../checkout-cta";
import type { Session } from "../manage-api";
import { formatPaymentDeadline, pollPendingPayment, type PaymentNotice } from "../pending-payment";

type ManageApiModule = typeof import("../manage-api");

let api: ManageApiModule;
let fetchMock: ReturnType<typeof vi.fn>;

// manage-api.ts touches `window`: a fake is installed BEFORE a fresh import.
beforeEach(async () => {
  vi.resetModules();
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  (globalThis as any).sessionStorage = storage;
  (globalThis as any).window = { sessionStorage: storage, location: { assign: vi.fn() } };
  fetchMock = vi.fn();
  (globalThis as any).fetch = fetchMock;
  api = await import("../manage-api");
});

function answer(status: number, body: unknown): Response {
  return { ok: status < 300, status, statusText: "", json: async () => body } as unknown as Response;
}

const session = { token: "tok", tenantId: "t1", email: "a@b.c", role: "manager" } as Session;
const pending = { url: "https://invoice.stripe.test/i/1", expires_at: "2026-12-11T12:30:00+00:00" };

describe("getPaymentNotice", () => {
  it("reads the Stripe page, the deadline and the reason with the session token", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, { pending: { ...pending, reason: "card_declined" }, problem: "card_declined" }),
    );

    await expect(api.getPaymentNotice(session)).resolves.toEqual({
      pending: { url: pending.url, expiresAt: pending.expires_at, reason: "card_declined" },
      problem: "card_declined",
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/billing/pending-payment");
  });

  it("a renewal or an expired purchase has a reason but nothing to pay here", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { pending: null, problem: "expired" }));

    await expect(api.getPaymentNotice(session)).resolves.toEqual({ pending: null, problem: "expired" });
  });

  it("an unknown reason is dropped, never shown", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, { pending: { ...pending, reason: "Your card was declined." }, problem: "x" }),
    );

    await expect(api.getPaymentNotice(session)).resolves.toEqual({
      pending: { url: pending.url, expiresAt: pending.expires_at, reason: null },
      problem: null,
    });
  });

  it.each([
    ["nothing pending", 200, { pending: null }],
    ["a body that is not the contract", 200, {}],
    ["a link that is not https", 200, { pending: { ...pending, url: "javascript:alert(1)" } }],
  ])("has nothing to pay for %s", async (_name, status, body) => {
    fetchMock.mockResolvedValueOnce(answer(status, body));
    await expect(api.getPaymentNotice(session)).resolves.toEqual({ pending: null, problem: null });
  });

  it.each([
    ["a brain-api without the route", 404, { detail: "Not Found" }],
    ["a person without billing rights", 403, { detail: "billing_role_required" }],
  ])("resolves null for %s", async (_name, status, body) => {
    fetchMock.mockResolvedValueOnce(answer(status, body));
    await expect(api.getPaymentNotice(session)).resolves.toBeNull();
  });
});

describe("pollPendingPayment", () => {
  const found = { url: pending.url, expiresAt: pending.expires_at, reason: null };

  it("waits for a page to pay when told what counts as found", async () => {
    const nothing = { pending: null, problem: null };
    const later = { pending: found, problem: null };
    const read = vi.fn().mockResolvedValueOnce(nothing).mockResolvedValue(later);
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(
      pollPendingPayment<PaymentNotice>(read, {
        fromCheckout: true,
        wait,
        isFound: (n) => Boolean(n?.pending),
      }),
    ).resolves.toEqual(later);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("asks once when the buyer did not just come from the checkout", async () => {
    const read = vi.fn().mockResolvedValue(null);
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(pollPendingPayment(read, { fromCheckout: false, wait })).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it("keeps asking after a checkout, since Stripe's event can be a few seconds late", async () => {
    const read = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(found);
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(pollPendingPayment(read, { fromCheckout: true, wait })).resolves.toEqual(found);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("gives up after a bounded number of tries", async () => {
    const read = vi.fn().mockResolvedValue(null);
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(pollPendingPayment(read, { fromCheckout: true, wait })).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(10);
    expect(wait).toHaveBeenCalledTimes(9);
  });

  it("stops asking once the screen is gone", async () => {
    const read = vi.fn().mockResolvedValue(null);
    const wait = vi.fn().mockResolvedValue(undefined);
    const cancelled = () => read.mock.calls.length >= 2;

    await pollPendingPayment(read, { fromCheckout: true, wait, cancelled });
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe("formatPaymentDeadline", () => {
  it("shows day and time in Brasília", () => {
    expect(formatPaymentDeadline("2026-12-11T12:30:00+00:00")).toBe("11/12 às 09:30");
  });

  it("is empty for an unreadable date", () => {
    expect(formatPaymentDeadline("not a date")).toBe("");
  });
});

describe("a second purchase while the first is pending", () => {
  it("is explained in plain words", () => {
    expect(checkoutErrorMessage(409, "payment_pending")).toBe(
      "Há um pagamento aguardando confirmação. Conclua em Cobrança antes de contratar de novo.",
    );
  });
});
