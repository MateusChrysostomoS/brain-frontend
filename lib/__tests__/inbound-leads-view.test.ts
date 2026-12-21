// Wiring of the admin "Cadastros" view, without a DOM: the hooks are stubbed so the
// component can be called as a function and its element tree walked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdminInboundLead, Session } from "../manage-api";

const h = vi.hoisted(() => ({
  state: undefined as unknown,
  ref: undefined as { current: unknown } | undefined,
  effects: [] as Array<() => unknown>,
  list: vi.fn(),
  patch: vi.fn(),
  remove: vi.fn(),
  replace: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useReducer: (reducer: (s: unknown, a: unknown) => unknown, initial: unknown) => {
    h.state ??= initial;
    return [h.state, (action: unknown) => { h.state = reducer(h.state, action); }];
  },
  useRef: (value: unknown) => (h.ref ??= { current: value }),
  useEffect: (fn: () => unknown) => { h.effects.push(fn); },
  useCallback: (fn: unknown) => fn,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace }) }));
vi.mock("../manage-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../manage-api")>()),
  adminListInboundLeads: h.list,
  adminPatchInboundLead: h.patch,
  adminDeleteInboundLead: h.remove,
  clearSession: h.clear,
}));
vi.mock("../../app/(site)/_components/usePortalGuard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../app/(site)/_components/usePortalGuard")>()),
  usePortalGuard: () => ({ session: { token: "synthetic", role: "admin" }, ready: true }),
}));

import { ManageApiError } from "../manage-api";
import { billingPlanLabel } from "../billing-copy";
import { ADDON_SUMMARY_LABEL } from "../signup-addon-labels";
import { InboundLeadsView } from "../../app/(site)/admin/inbound/_components/InboundLeadsView";
import AdminInboundPage from "../../app/(site)/admin/inbound/page";

const session = { token: "synthetic", role: "admin", tenantId: "", email: "admin@example.com" } as Session;

function lead(id: string, overrides: Partial<AdminInboundLead> = {}): AdminInboundLead {
  return {
    id,
    email: `${id}@example.com`,
    name: `Pessoa ${id}`,
    clinic_name: `Clínica ${id}`,
    phone: "+5500000000000",
    catalog_ids: ["secretaria_anual", "complete_clinic_combo"],
    tenant_id: null,
    stage: "checkout_started",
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

const page = (items: AdminInboundLead[], total = items.length, skip = 0) => ({ items, total, skip, limit: 50 });

function walk(node: any, out: any[] = []): any[] {
  if (Array.isArray(node)) node.forEach((child) => walk(child, out));
  else if (typeof node === "string" || typeof node === "number") out.push(String(node));
  else if (node && typeof node === "object") {
    if (typeof node.type === "function") return walk(node.type(node.props), out);
    out.push(node);
    walk(node.props?.children, out);
  }
  return out;
}
const render = () => walk(InboundLeadsView({ session }));
const textOf = (nodes: any[]) => nodes.filter((n) => typeof n === "string").join("");
const text = () => textOf(render());
const elements = (type: string) => render().filter((n) => n?.type === type);
const buttons = (label: string) => elements("button").filter((b) => textOf(walk(b.props.children)) === label);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount() {
  render();
  h.effects[0]();
  await settle();
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", { confirm: vi.fn(() => true) });
  h.state = undefined;
  h.ref = undefined;
  h.effects = [];
  for (const mock of [h.list, h.patch, h.remove, h.replace, h.clear]) mock.mockReset();
  h.list.mockResolvedValue(page([lead("a")]));
});

describe("InboundLeadsView", () => {
  it("shows a lead without putting personal data in a link, and never logs it", async () => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    await mount();

    expect(h.list.mock.calls[0]).toEqual([session, { stage: undefined, abandoned: false, skip: 0, limit: 50 }]);
    for (const shown of [
      "Pessoa a", "Clínica a", "a@example.com", "+5500000000000",
      "secretarIA Anual, PreCheck + secretarIA", "Foi para o pagamento", "Não finalizou",
      "Criado em", "Última atividade", "Novo", "Excluir (LGPD)",
    ]) {
      expect(text()).toContain(shown);
    }
    expect(render().filter((n) => n?.props?.href !== undefined)).toEqual([]);
    for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  });

  it("offers no action that suggests creating a clinic", async () => {
    h.patch.mockResolvedValueOnce(lead("a", { contact_status: "converted" }));
    await mount();

    expect(text()).not.toContain("Converter em tenant");
    buttons("Marcar como convertido")[0].props.onClick();
    await settle();

    expect(h.patch.mock.calls[0]).toEqual([session, "a", "converted"]);
  });

  it("names add-ons with their signup label instead of the generic plan text", async () => {
    h.list.mockReset();
    h.list.mockResolvedValue(
      page([lead("a", { catalog_ids: ["secretaria_basico", "analytics_bi_advanced", "pix_deposit", "future_thing"] })]),
    );
    await mount();

    const products = text().match(/Produtos:\s(.*?)Criado em/)?.[1] ?? "";
    expect(products).toBe(
      [
        billingPlanLabel("secretaria_basico"),
        ADDON_SUMMARY_LABEL.analytics_bi_advanced,
        ADDON_SUMMARY_LABEL.pix_deposit,
        billingPlanLabel("future_thing"),
      ].join(", "),
    );
  });

  it("asks the server again for each filter", async () => {
    await mount();
    buttons("Pagou")[0].props.onClick();
    await settle();
    elements("input")[0].props.onChange({ target: { checked: true } });
    await settle();

    expect(h.list.mock.calls[2][1]).toEqual({ stage: "paid", abandoned: true, skip: 0, limit: 50 });
    expect(text()).toContain("Só quem não finalizou");
  });

  it("keeps the newer list when an earlier request answers late", async () => {
    let answerLate!: (value: unknown) => void;
    h.list.mockReset();
    h.list.mockReturnValueOnce(new Promise((resolve) => { answerLate = resolve; }));
    h.list.mockResolvedValueOnce(page([lead("paid")]));
    await mount();

    buttons("Pagou")[0].props.onClick();
    await settle();
    answerLate(page([lead("stale")]));
    await settle();

    expect(text()).toContain("Pessoa paid");
    expect(text()).not.toContain("Pessoa stale");
  });

  it("loads the next page from the number of rows already shown", async () => {
    h.list.mockReset();
    h.list.mockResolvedValueOnce(page([lead("a")], 2));
    h.list.mockResolvedValueOnce(page([lead("b")], 2, 1));
    await mount();

    buttons("Carregar mais")[0].props.onClick();
    await settle();

    expect(h.list.mock.calls[1][1]).toEqual({ stage: undefined, abandoned: false, skip: 1, limit: 50 });
    expect(text()).toContain("Pessoa a");
    expect(text()).toContain("Pessoa b");
    expect(buttons("Carregar mais")).toEqual([]);
  });

  it("patches the contact status", async () => {
    h.patch.mockResolvedValueOnce(lead("a", { contact_status: "dismissed" }));
    await mount();

    buttons("Descartar")[0].props.onClick();
    await settle();

    expect(h.patch.mock.calls[0]).toEqual([session, "a", "dismissed"]);
    expect(text()).toContain("Descartado");
    expect(buttons("Descartar")).toEqual([]);
  });

  it("deletes only after the confirmation", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("window", { confirm });
    await mount();

    buttons("Excluir (LGPD)")[0].props.onClick();
    await settle();
    expect(confirm).toHaveBeenCalledWith(
      "Remover este cadastro da lista de leads? Se a pessoa criou conta ou clínica, esses dados continuam e precisam ser apagados à parte. Isso não pode ser desfeito.",
    );
    expect(h.remove).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    h.remove.mockResolvedValueOnce(undefined);
    buttons("Excluir (LGPD)")[0].props.onClick();
    await settle();
    expect(h.remove.mock.calls[0]).toEqual([session, "a"]);
    expect(text()).not.toContain("Pessoa a");
    expect(text()).toContain("Nenhum cadastro encontrado.");
  });

  it("keeps the card and shows an error when deleting fails", async () => {
    h.remove.mockRejectedValueOnce(new ManageApiError(500, "boom"));
    await mount();

    buttons("Excluir (LGPD)")[0].props.onClick();
    await settle();

    expect(text()).toContain("Pessoa a");
    expect(text()).toContain("Não foi possível excluir o cadastro. Tente novamente.");
    expect(buttons("Excluir (LGPD)")[0].props.disabled).toBe(false);
  });

  it("clears the session and goes to /login on 401", async () => {
    h.list.mockReset();
    h.list.mockRejectedValueOnce(new ManageApiError(401, "expired"));
    await mount();

    expect(h.clear).toHaveBeenCalled();
    expect(h.replace).toHaveBeenCalledWith("/login");
  });
});

describe("/admin/inbound tabs", () => {
  it("opens on Demonstrações with its original content", () => {
    const html = renderToStaticMarkup(React.createElement(AdminInboundPage));

    expect(html).toMatch(/aria-selected="true"[^>]*>Demonstrações</);
    expect(html).toMatch(/aria-selected="false"[^>]*>Cadastros</);
    expect(html).toMatch(/aria-selected="false"[^>]*>Usaram o demo</);
    expect(html).toContain("Agendar demonstração");
    expect(html).toContain("Filtrar leads por status");
    expect(html).not.toContain("Só quem não finalizou");
  });
});
