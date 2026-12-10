import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkoutErrorMessage } from "../checkout-cta";
import type { Session } from "../manage-api";
import { formatPaymentDeadline, pollPendingPayment } from "../pending-payment";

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

describe("getPendingPayment", () => {
  it("reads the Stripe page and the deadline with the session token", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { pending }));

    await expect(api.getPendingPayment(session)).resolves.toEqual({
      url: pending.url,
      expiresAt: pending.expires_at,
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/billing/pending-payment");
  });

  it.each([
    ["nothing pending", 200, { pending: null }],
    ["a brain-api without the route", 404, { detail: "Not Found" }],
    ["a person without billing rights", 403, { detail: "billing_role_required" }],
    ["a body that is not the contract", 200, {}],
    ["a link that is not https", 200, { pending: { ...pending, url: "javascript:alert(1)" } }],
  ])("resolves null for %s", async (_name, status, body) => {
    fetchMock.mockResolvedValueOnce(answer(status, body));
    await expect(api.getPendingPayment(session)).resolves.toBeNull();
  });
});

describe("pollPendingPayment", () => {
  const found = { url: pending.url, expiresAt: pending.expires_at };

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
