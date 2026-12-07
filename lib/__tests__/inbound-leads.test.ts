import { describe, expect, it } from "vitest";

import {
  CONTACT_LABEL,
  INITIAL_LEAD_LIST,
  STAGE_LABEL,
  contactActions,
  inboundLeadsQuery,
  leadListReducer,
  type LeadListAction,
  type LeadListState,
} from "../inbound-leads";
import type { AdminInboundLead } from "../manage-api";

function lead(id: string, overrides: Partial<AdminInboundLead> = {}): AdminInboundLead {
  return {
    id,
    email: `${id}@example.com`,
    name: `Pessoa ${id}`,
    clinic_name: "Clínica",
    phone: "+5500000000000",
    catalog_ids: ["secretaria_basico"],
    tenant_id: null,
    stage: "verified",
    created_at: "2026-12-01T12:00:00Z",
    last_activity_at: "2026-12-02T12:00:00Z",
    subscribed_at: null,
    first_paid_at: null,
    consent_at: null,
    consent_version: null,
    contact_status: "new",
    abandoned: true,
    ...overrides,
  };
}

function page(ids: string[], total: number, skip = 0) {
  return { items: ids.map((id) => lead(id)), total, skip, limit: 50 };
}

function run(actions: LeadListAction[], from: LeadListState = INITIAL_LEAD_LIST): LeadListState {
  return actions.reduce(leadListReducer, from);
}

const ids = (state: LeadListState) => state.items?.map((l) => l.id) ?? null;
const ALL = { abandoned: false };

function loaded(listIds: string[], total = listIds.length): LeadListState {
  return run([
    { type: "request", requestId: 1, filter: ALL, append: false },
    { type: "page", requestId: 1, page: page(listIds, total) },
  ]);
}

describe("inboundLeadsQuery", () => {
  it("defaults to the first page of 50", () => {
    expect(inboundLeadsQuery({})).toBe("?skip=0&limit=50");
  });

  it("sends every filter in order", () => {
    expect(inboundLeadsQuery({ stage: "paid", abandoned: true, skip: 50, limit: 50 })).toBe(
      "?stage=paid&abandoned=true&skip=50&limit=50",
    );
  });

  it("omits abandoned when false", () => {
    expect(inboundLeadsQuery({ abandoned: false })).toBe("?skip=0&limit=50");
  });
});

describe("labels and contact transitions", () => {
  it("names every stage and contact status in PT-BR", () => {
    expect(STAGE_LABEL).toEqual({
      verified: "E-mail confirmado",
      checkout_started: "Foi para o pagamento",
      subscribed: "Assinou (teste grátis)",
      paid: "Pagou",
      lost: "Perdido",
    });
    expect(CONTACT_LABEL).toEqual({
      new: "Novo",
      contacted: "Contatado",
      converted: "Convertido",
      dismissed: "Descartado",
    });
  });

  it("follows the demo request status machine", () => {
    expect(contactActions("new").map((a) => a.status)).toEqual(["contacted", "converted", "dismissed"]);
    expect(contactActions("contacted").map((a) => a.status)).toEqual(["converted", "dismissed"]);
    expect(contactActions("converted")).toEqual([]);
    expect(contactActions("dismissed")).toEqual([]);
  });

  it("words the buttons as status changes, never as creating a clinic", () => {
    expect(contactActions("new").map((a) => a.label)).toEqual([
      "Marcar como contatado",
      "Marcar como convertido",
      "Descartar",
    ]);
    expect(contactActions("contacted").map((a) => a.label)).toEqual([
      "Marcar como convertido",
      "Descartar",
    ]);
  });
});

describe("leadListReducer", () => {
  it("drops a slower answer from an earlier filter", () => {
    const state = run([
      { type: "request", requestId: 1, filter: ALL, append: false },
      { type: "request", requestId: 2, filter: { stage: "paid", abandoned: false }, append: false },
      { type: "page", requestId: 2, page: page(["paid-1"], 1) },
      { type: "page", requestId: 1, page: page(["old-1", "old-2"], 2) },
      { type: "requestFailed", requestId: 1 },
    ]);
    expect(ids(state)).toEqual(["paid-1"]);
    expect(state.filter.stage).toBe("paid");
    expect(state.failed).toBe(false);
    expect(state.loading).toBe(false);
  });

  it("clears the rows as soon as the filter changes", () => {
    const state = run(
      [{ type: "request", requestId: 2, filter: { abandoned: true }, append: false }],
      loaded(["a"], 80),
    );
    expect(state.items).toBeNull();
    expect(state.hasMore).toBe(false);
    expect(state.loading).toBe(true);
  });

  it("appends the next page without repeating a row", () => {
    const first = loaded(["a", "b"], 4);
    expect(first.hasMore).toBe(true);
    const state = run(
      [
        { type: "request", requestId: 2, filter: ALL, append: true },
        // "b" slid onto page two because a newer lead arrived in between.
        { type: "page", requestId: 2, page: page(["b", "c"], 4, 2) },
      ],
      first,
    );
    expect(ids(state)).toEqual(["a", "b", "c"]);
    expect(state.hasMore).toBe(false);
  });

  it("ignores a next page that arrives after the filter changed", () => {
    const state = run(
      [
        { type: "request", requestId: 2, filter: ALL, append: true },
        { type: "request", requestId: 3, filter: { stage: "lost", abandoned: false }, append: false },
        { type: "page", requestId: 3, page: page(["lost-1"], 1) },
        { type: "page", requestId: 2, page: page(["c"], 3, 2) },
      ],
      loaded(["a", "b"], 3),
    );
    expect(ids(state)).toEqual(["lost-1"]);
  });

  it("keeps the loaded rows when loading more fails", () => {
    const state = run(
      [
        { type: "request", requestId: 2, filter: ALL, append: true },
        { type: "requestFailed", requestId: 2 },
      ],
      loaded(["a"], 2),
    );
    expect(ids(state)).toEqual(["a"]);
    expect(state.failed).toBe(true);
    expect(state.hasMore).toBe(true);
  });

  it("replaces a patched lead and removes a deleted one", () => {
    const state = run(
      [
        { type: "mutationStarted", id: "a" },
        { type: "patched", lead: lead("a", { contact_status: "contacted" }) },
        { type: "mutationStarted", id: "b" },
        { type: "removed", id: "b" },
      ],
      loaded(["a", "b"]),
    );
    expect(ids(state)).toEqual(["a"]);
    expect(state.items?.[0].contact_status).toBe("contacted");
    expect(state.busyIds).toEqual([]);
  });

  it("keeps the card and records the error when a mutation fails, then clears it on retry", () => {
    const failed = run(
      [
        { type: "mutationStarted", id: "a" },
        { type: "mutationFailed", id: "a", message: "falhou" },
      ],
      loaded(["a"]),
    );
    expect(ids(failed)).toEqual(["a"]);
    expect(failed.rowErrors).toEqual({ a: "falhou" });
    expect(failed.busyIds).toEqual([]);

    const retrying = run([{ type: "mutationStarted", id: "a" }], failed);
    expect(retrying.rowErrors).toEqual({});
    expect(retrying.busyIds).toEqual(["a"]);
  });
});
