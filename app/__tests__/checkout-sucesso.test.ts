// /checkout/sucesso — the privacy confirmation between "your account is ready"
// and the portal. Drives the real page (polling effect and button) with the React
// hooks held in plain slots, since this repo tests without a DOM.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { ReactElement } from "react";

const harness = vi.hoisted(() => ({
  slots: [] as unknown[],
  index: 0,
  effects: [] as Array<() => unknown>,
  query: "",
  portal: "https://portal.example",
  routerReplace: vi.fn(),
  getOnboardingStatus: vi.fn(),
  getSession: vi.fn(),
  ensureSession: vi.fn(),
  acceptPrivacyPolicy: vi.fn(),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => {
    const slot = harness.index++;
    if (!(slot in harness.slots)) harness.slots[slot] = initial;
    return [harness.slots[slot], (next: unknown) => (harness.slots[slot] = next)];
  },
  useEffect: (effect: () => unknown) => {
    harness.effects.push(effect);
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: harness.routerReplace }),
  useSearchParams: () => new URLSearchParams(harness.query),
}));
vi.mock("@/lib/manage-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/manage-api")>()),
  getOnboardingStatus: harness.getOnboardingStatus,
  getSession: harness.getSession,
  ensureSession: harness.ensureSession,
  acceptPrivacyPolicy: harness.acceptPrivacyPolicy,
}));
vi.mock("@/lib/console-return", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/console-return")>()),
  get BRAIN_MESSAGE_URL() {
    return harness.portal;
  },
}));

import CheckoutSucessoPage from "../(site)/checkout/sucesso/page";

type Node = ReactElement<Record<string, any>>;

const session = { token: "secret-token", email: "doc@clinic.com", tenantId: "t1", role: "doctor" };
let locationReplace: ReturnType<typeof vi.fn>;

// Page -> Suspense -> router -> the screen it picked -> CheckoutShell element.
function render(): Node {
  harness.index = 0;
  harness.effects = [];
  const suspense = CheckoutSucessoPage() as Node;
  const router = suspense.props.children as Node;
  const screen = (router.type as (props: unknown) => Node)(router.props);
  return (screen.type as (props: unknown) => Node)(screen.props);
}

function all(node: unknown, predicate: (n: Node) => boolean, found: Node[] = []): Node[] {
  if (Array.isArray(node)) node.forEach((child) => all(child, predicate, found));
  else if (node && typeof node === "object") {
    const element = node as Node;
    if (predicate(element)) found.push(element);
    all(element.props?.children, predicate, found);
  }
  return found;
}

const acceptButton = (tree: Node) =>
  all(tree, (n) => n.type === "button" && n.props.children === "Aceitar e entrar")[0];
const policyLink = (tree: Node) =>
  all(tree, (n) => n.type === "a" && n.props.children === "Política de privacidade")[0];

// Loads the page and lets the first status check and session restore finish.
async function load(query: string): Promise<Node> {
  harness.query = query;
  render();
  harness.effects.forEach((effect) => effect());
  await vi.advanceTimersByTimeAsync(0);
  return render();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  locationReplace = vi.fn();
  vi.stubGlobal("window", { location: { replace: locationReplace } });
  harness.slots = [];
  harness.portal = "https://portal.example";
  harness.routerReplace.mockReset();
  harness.getOnboardingStatus.mockReset().mockResolvedValue({ status: "ready" });
  harness.getSession.mockReset().mockReturnValue(session);
  harness.ensureSession.mockReset().mockResolvedValue(session);
  harness.acceptPrivacyPolicy.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  ["paid signup", "session_id=cs_test_1"],
  ["courtesy coupon", "courtesy=1"],
])("ready with a session (%s)", (_label, query) => {
  it("shows the policy link and the button instead of entering by itself", async () => {
    const tree = await load(query);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(acceptButton(tree)).toBeDefined();
    expect(acceptButton(tree).props.disabled).toBe(false);
    expect(policyLink(tree).props).toMatchObject({
      href: "https://portal.example/privacidade/",
      target: "_blank",
      rel: "noopener noreferrer",
    });
    expect(harness.acceptPrivacyPolicy).not.toHaveBeenCalled();
    expect(locationReplace).not.toHaveBeenCalled();
    expect(harness.routerReplace).not.toHaveBeenCalled();
  });

  it("records the acceptance, then enters the portal", async () => {
    const tree = await load(query);
    await acceptButton(tree).props.onClick();

    expect(harness.acceptPrivacyPolicy).toHaveBeenCalledWith(session, "2026-12-10");
    expect(locationReplace).toHaveBeenCalledWith("https://portal.example/");
  });
});

describe("Aceitar e entrar", () => {
  it("is disabled while it is working", async () => {
    harness.acceptPrivacyPolicy.mockReturnValue(new Promise(() => {}));
    const tree = await load("courtesy=1");
    void acceptButton(tree).props.onClick();

    expect(acceptButton(render()).props.disabled).toBe(true);
  });

  it("enters when the acceptance call fails", async () => {
    harness.acceptPrivacyPolicy.mockRejectedValue(new Error("503"));
    const tree = await load("session_id=cs_test_1");
    await acceptButton(tree).props.onClick();

    expect(locationReplace).toHaveBeenCalledWith("https://portal.example/");
  });

  it("enters after about five seconds when the acceptance call hangs", async () => {
    harness.acceptPrivacyPolicy.mockReturnValue(new Promise(() => {}));
    const tree = await load("session_id=cs_test_1");
    const clicked = acceptButton(tree).props.onClick();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(locationReplace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await clicked;
    expect(locationReplace).toHaveBeenCalledWith("https://portal.example/");
  });
});

// Every string on screen, in order.
function words(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(words).join(" ");
  if (node && typeof node === "object") return words((node as Node).props?.children);
  return "";
}

describe("a first charge that did not go through (owner, 2026-12-11)", () => {
  it.each([
    ["card_declined", /O banco recusou o cartão/, "/app/billing"],
    ["authentication_required", /O banco pediu uma confirmação/, "/app/billing"],
    ["processing", /em análise/, "/app/billing"],
    ["expired", /prazo/, "/app/planos"],
  ])("says why (%s) and where to go next", async (reason, title, href) => {
    harness.getOnboardingStatus.mockResolvedValue({ status: "failed", reason });
    const tree = await load("session_id=cs_test_1");

    expect(words(tree)).toMatch(title);
    expect(words(tree)).not.toMatch(/Algo deu errado/);
    expect(all(tree, (n) => n.props?.href === href)).toHaveLength(1);
  });

  it("with no reason, it still does not say 'Algo deu errado'", async () => {
    harness.getOnboardingStatus.mockResolvedValue({ status: "failed" });
    const tree = await load("session_id=cs_test_1");

    expect(words(tree)).not.toMatch(/Algo deu errado/);
    expect(all(tree, (n) => n.props?.href === "/#contato")).toHaveLength(1);
  });

  it("never shows a reason it does not know", async () => {
    harness.getOnboardingStatus.mockResolvedValue({ status: "failed", reason: "Your card was declined." });
    const tree = await load("session_id=cs_test_1");

    expect(words(tree)).not.toMatch(/Your card/);
  });
});

describe("edges", () => {
  it("omits only the link when the Portal address is unusable", async () => {
    harness.portal = "";
    const tree = await load("courtesy=1");

    expect(policyLink(tree)).toBeUndefined();
    await acceptButton(tree).props.onClick();
    expect(harness.acceptPrivacyPolicy).toHaveBeenCalled();
    expect(harness.routerReplace).toHaveBeenCalledWith("/app/billing");
  });

  it("asks for sign-in, with no privacy step, when there is no session", async () => {
    harness.getSession.mockReturnValue(null);
    harness.ensureSession.mockResolvedValue(null);
    const tree = await load("session_id=cs_test_1");

    expect(acceptButton(tree)).toBeUndefined();
    expect(all(tree, (n) => n.props?.href === "/login")).toHaveLength(1);
    expect(locationReplace).not.toHaveBeenCalled();
  });

  it("leaves the console return alone", async () => {
    const tree = await load("origem=console&session_id=cs_test_1");

    expect(acceptButton(tree)).toBeUndefined();
    expect(locationReplace).toHaveBeenCalledWith("https://portal.example/");
    expect(harness.acceptPrivacyPolicy).not.toHaveBeenCalled();
  });

  it("puts no token or e-mail in links or logs", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level),
    );
    harness.acceptPrivacyPolicy.mockRejectedValue(new Error("503"));
    const tree = await load("session_id=cs_test_1");
    const hrefs = all(tree, (n) => typeof n.props?.href === "string").map((n) => n.props.href);
    await acceptButton(tree).props.onClick();

    for (const url of [...hrefs, ...locationReplace.mock.calls.flat()]) {
      expect(url).not.toMatch(/secret-token|doc@clinic\.com|doc%40clinic|cs_test_1/);
    }
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
