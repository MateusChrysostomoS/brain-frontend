// The admin "Usaram o demo" view, without a DOM: hooks stubbed, the component called as a function.
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdminDemoVisit, Session } from "../manage-api";

const h = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  effects: [] as Array<() => unknown>,
  list: vi.fn(),
  remove: vi.fn(),
  replace: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => {
    const i = h.at++;
    if (!(i in h.slots)) h.slots[i] = initial;
    const set = (v: unknown) => { h.slots[i] = typeof v === "function" ? (v as (p: unknown) => unknown)(h.slots[i]) : v; };
    return [h.slots[i], set];
  },
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (fn: () => unknown) => { h.effects.push(fn); },
  useCallback: (fn: unknown) => fn,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace }) }));
vi.mock("../manage-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../manage-api")>()),
  adminListDemoVisits: h.list,
  adminDeleteDemoVisit: h.remove,
  clearSession: h.clear,
}));

import { DemoVisitsView } from "../../app/(site)/admin/inbound/_components/DemoVisitsView";
import { ManageApiError } from "../manage-api";

// The classic JSX transform of vitest here needs React in scope.
vi.stubGlobal("React", React);

const session = { token: "synthetic", role: "admin" } as Session;
const visit = (id: string, over: Partial<AdminDemoVisit> = {}): AdminDemoVisit => ({
  id, clinic_name: `Clínica ${id}`, visitor_name: null, stage: "conversation", clicked_buy: false,
  created_at: "2026-12-21T12:00:00Z", last_seen_at: "2026-12-21T12:05:00Z", ...over,
});
const page = (items: AdminDemoVisit[], total = items.length) => ({ items, total, skip: 0, limit: 50 });

type El = React.ReactElement<{ children?: React.ReactNode; onClick?: () => void; disabled?: boolean }>;
function render(): El {
  h.at = 0;
  h.effects = [];
  return DemoVisitsView({ session }) as El;
}
function buttons(label: string): El[] {
  const found: El[] = [];
  const walk = (node: React.ReactNode): void => {
    React.Children.forEach(node, (child) => {
      if (!React.isValidElement(child)) return;
      const el = child as El;
      if (el.type === "button" && renderToStaticMarkup(el).includes(label)) found.push(el);
      walk(el.props.children);
    });
  };
  walk(render());
  return found;
}
const text = () => renderToStaticMarkup(render());
const settle = () => new Promise((r) => setTimeout(r, 0));
async function mount() {
  render();
  h.effects[0]();
  await settle();
}

beforeEach(() => {
  h.slots = [];
  for (const fn of [h.list, h.remove, h.replace, h.clear]) fn.mockReset();
  vi.stubGlobal("window", { confirm: () => true });
});

describe("DemoVisitsView", () => {
  it("shows who used it, how far they got and who pressed the button, as plain text", async () => {
    h.list.mockResolvedValueOnce(page([visit("a", { clinic_name: "<b>Olhos</b>", visitor_name: "Ana", stage: "complete", clicked_buy: true }), visit("b")]));
    await mount();
    expect(h.list).toHaveBeenCalledWith(session, { skip: 0, limit: 50 });
    const html = text();
    for (const t of ["&lt;b&gt;Olhos&lt;/b&gt;", "Ana", "Viu o painel completo", "Clicou em Quero a minha", "Sem nome", "Testou a conversa"]) expect(html).toContain(t);
    expect(buttons("Carregar mais")).toHaveLength(0);
  });

  it("loads the next page without repeating a row", async () => {
    h.list.mockResolvedValueOnce(page([visit("a"), visit("b")], 3)).mockResolvedValueOnce(page([visit("b"), visit("c")], 3));
    await mount();
    buttons("Carregar mais")[0].props.onClick!();
    await settle();
    expect(h.list).toHaveBeenLastCalledWith(session, { skip: 2, limit: 50 });
    expect(text().match(/<article/g)).toHaveLength(3);
    expect(buttons("Carregar mais")).toHaveLength(0);
  });

  it("deletes one, and keeps it when the server refuses", async () => {
    h.list.mockResolvedValueOnce(page([visit("a"), visit("b")]));
    await mount();
    h.remove.mockRejectedValueOnce(new ManageApiError(500, "boom"));
    buttons("Excluir (LGPD)")[0].props.onClick!();
    await settle();
    expect(text()).toContain("Não foi possível excluir o registro");
    h.remove.mockResolvedValueOnce(undefined);
    buttons("Excluir (LGPD)")[0].props.onClick!();
    await settle();
    expect(h.remove).toHaveBeenLastCalledWith(session, "a");
    expect(text()).not.toContain("Clínica a");
    expect(text()).toContain("Clínica b");
  });

  it("says when nobody used it, offers a retry on failure and leaves on 401", async () => {
    h.list.mockResolvedValueOnce(page([]));
    await mount();
    expect(text()).toContain("Ninguém usou o demo ainda.");
    h.slots = [];
    h.list.mockRejectedValueOnce(new ManageApiError(500, "boom"));
    await mount();
    expect(buttons("Tentar de novo")).toHaveLength(1);
    h.slots = [];
    h.list.mockRejectedValueOnce(new ManageApiError(401, "expired"));
    await mount();
    expect(h.replace).toHaveBeenCalledWith("/login");
  });
});
