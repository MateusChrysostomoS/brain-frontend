import { describe, expect, it } from "vitest";

import {
  OFFER_PLAN_IDS,
  accountGateRoutes,
  assinarPath,
  cadastroGateRedirect,
  parseOffer,
  plansDestination,
  plansPagePath,
} from "../offer-routing";
import { safeNextPath } from "../safe-next";
import { resolvePlan } from "../../app/(site)/cadastro/lib/plans";

const q = (s: string) => new URLSearchParams(s);

describe("parseOffer", () => {
  it("parses an allow-listed offer and drops everything else", () => {
    expect(parseOffer(q("plan=secretaria_anual&catalog=secretaria_anual,evil,analytics_bi_advanced&origem=Console&precheck_template_slug=../x")))
      .toEqual({ plan: "secretaria_anual", catalogIds: ["secretaria_anual", "analytics_bi_advanced"] });
    expect(parseOffer(q("plan=precheck"))?.plan).toBe("precheck_basic");
    expect(parseOffer(q("plan=enterprise"))).toBeNull();
    expect(parseOffer(q("plan=precheck_basic&precheck_template_slug=cardiologia&origem=console")))
      .toEqual({ plan: "precheck_basic", catalogIds: ["precheck_basic"], templateSlug: "cardiologia", origem: "console" });
  });

  it.each(["constructor", "__proto__", "toString", "hasOwnProperty", ""])(
    "rejects plan=%s (membership test, not an object-key lookup)",
    (plan) => {
      expect(parseOffer(q(`plan=${plan}`))).toBeNull();
    },
  );

  it("drops prototype names from the catalog too", () => {
    expect(parseOffer(q("plan=precheck_basic&catalog=constructor,__proto__,precheck_basic"))?.catalogIds)
      .toEqual(["precheck_basic"]);
  });

  it("trims, dedupes, prepends the plan when missing and caps the catalog at 4", () => {
    expect(parseOffer(q("plan=precheck_basic&catalog= analytics_bi_advanced , analytics_bi_advanced"))?.catalogIds)
      .toEqual(["precheck_basic", "analytics_bi_advanced"]);
    expect(parseOffer(q("plan=precheck_basic&catalog=,,"))?.catalogIds).toEqual(["precheck_basic"]);
    expect(
      parseOffer(q("plan=complete_clinic_combo&catalog=precheck_start,precheck_basic,precheck_advanced,secretaria_basico,secretaria_anual"))
        ?.catalogIds,
    ).toEqual(["complete_clinic_combo", "precheck_start", "precheck_basic", "precheck_advanced"]);
  });

  it("never lets the cap drop the plan: plan in fifth position stays, at index 0", () => {
    expect(
      parseOffer(q("plan=complete_clinic_combo&catalog=precheck_start,precheck_basic,precheck_advanced,secretaria_basico,complete_clinic_combo"))
        ?.catalogIds,
    ).toEqual(["complete_clinic_combo", "precheck_start", "precheck_basic", "precheck_advanced"]);
  });

  it("moves a plan that is present but not first to index 0", () => {
    expect(parseOffer(q("plan=precheck_basic&catalog=analytics_bi_advanced,precheck_basic"))?.catalogIds)
      .toEqual(["precheck_basic", "analytics_bi_advanced"]);
  });

  it("keeps only a well-formed template slug", () => {
    for (const bad of ["Cardiologia", "a/b", "a b", "a_b", "x".repeat(101), "%2E%2E"]) {
      expect(parseOffer(new URLSearchParams({ plan: "precheck_basic", precheck_template_slug: bad }))?.templateSlug, bad)
        .toBeUndefined();
    }
    expect(parseOffer(q(`plan=precheck_basic&precheck_template_slug=${"a".repeat(100)}`))?.templateSlug)
      .toBe("a".repeat(100));
  });
});

describe("paths", () => {
  it("builds /assinar and /app/planos in the fixed key order", () => {
    const offer = parseOffer(q("origem=console&precheck_template_slug=cardiologia&catalog=precheck_basic&plan=precheck_basic"));
    expect(assinarPath(offer))
      .toBe("/assinar?plan=precheck_basic&catalog=precheck_basic&precheck_template_slug=cardiologia&origem=console");
    // The plans page never carries the slug.
    expect(plansPagePath(offer)).toBe("/app/planos?plan=precheck_basic&catalog=precheck_basic&origem=console");
    expect(assinarPath(null)).toBe("/assinar");
    expect(plansPagePath(null)).toBe("/app/planos");
  });
});

describe("accountGateRoutes", () => {
  it("gate routes: existing account to login->planos, new account to signup with novo=1", () => {
    const r = accountGateRoutes(parseOffer(q("plan=precheck_basic&precheck_template_slug=cardiologia"))!);
    expect(r.newAccount).toBe("/cadastro?plan=precheck_basic&catalog=precheck_basic&precheck_template_slug=cardiologia&novo=1");
    expect(r.existingAccount).toBe("/login?next=%2Fapp%2Fplanos%3Fplan%3Dprecheck_basic%26catalog%3Dprecheck_basic");
    expect(safeNextPath(new URL(r.existingAccount, "https://x.invalid").searchParams.get("next"))).not.toBeNull();
    expect(accountGateRoutes(parseOffer(q("plan=complete_clinic_combo"))!).newAccount)
      .toBe("/secretaria/cadastro?plan=complete_clinic_combo&catalog=complete_clinic_combo&novo=1");
  });

  // TASK-093 (moved from checkout-cta.test.ts): anything that carries the secretarIA
  // signs up on the secretarIA-labelled route; a PreCheck-only purchase keeps /cadastro.
  it.each([
    ["plan=secretaria_basico", "/secretaria/cadastro?plan=secretaria_basico&catalog=secretaria_basico&novo=1"],
    ["plan=secretaria_anual", "/secretaria/cadastro?plan=secretaria_anual&catalog=secretaria_anual&novo=1"],
    ["plan=complete_clinic_combo", "/secretaria/cadastro?plan=complete_clinic_combo&catalog=complete_clinic_combo&novo=1"],
    [
      "plan=precheck_basic&catalog=precheck_basic,secretaria_basico",
      "/secretaria/cadastro?plan=precheck_basic&catalog=precheck_basic%2Csecretaria_basico&novo=1",
    ],
    ["plan=precheck_advanced", "/cadastro?plan=precheck_advanced&catalog=precheck_advanced&novo=1"],
  ])("newAccount for %s -> %s", (qs, expected) => {
    expect(accountGateRoutes(parseOffer(q(qs))!).newAccount).toBe(expected);
  });

  it("every existingAccount next is followed by /login and lands on /app/planos", () => {
    for (const plan of OFFER_PLAN_IDS) {
      const offer = parseOffer(q(`plan=${plan}&catalog=${plan},analytics_bi_advanced&origem=console`))!;
      const next = new URL(accountGateRoutes(offer).existingAccount, "https://x.invalid").searchParams.get("next");
      expect(safeNextPath(next), plan).toBe(next);
      expect(plansDestination(next), plan).toBe(plansPagePath(offer));
    }
  });
});

describe("cadastroGateRedirect", () => {
  it("cadastro without novo=1 goes to /assinar keeping allow-listed params", () => {
    expect(cadastroGateRedirect(q("plan=precheck_basic&precheck_template_slug=cardiologia")))
      .toBe("/assinar?plan=precheck_basic&catalog=precheck_basic&precheck_template_slug=cardiologia");
    expect(cadastroGateRedirect(q("plan=precheck_basic&novo=1"))).toBeNull();
    expect(cadastroGateRedirect(q("plan=nope"))).toBe("/assinar");
  });

  it("only novo=1 exactly opens the wizard", () => {
    expect(cadastroGateRedirect(q("plan=precheck_basic&novo=true"))).toBe("/assinar?plan=precheck_basic&catalog=precheck_basic");
    expect(cadastroGateRedirect(q("novo=1"))).toBeNull();
  });
});

describe("plansDestination", () => {
  it.each([
    ["/app/planos?plan=complete_clinic_combo&catalog=complete_clinic_combo", "/app/planos?plan=complete_clinic_combo&catalog=complete_clinic_combo"],
    ["/app/planos/?plan=secretaria_basico&next=https://evil.example", "/app/planos?plan=secretaria_basico&catalog=secretaria_basico"],
    ["/app/planos?origem=console", "/app/planos"],                  // no plan -> bare page, origem dropped with it
    ["/app/planos?plan=precheck_basic&origem=console", "/app/planos?plan=precheck_basic&catalog=precheck_basic&origem=console"],
    ["//evil.example/app/planos", null], ["https://evil.example/app/planos", null],
    ["/%2F%2Fevil.example/app/planos", null], ["/app/billing", null], [null, null],
  ])("plansDestination(%s) -> %s", (raw, expected) => expect(plansDestination(raw)).toBe(expected));

  // Hostile values beyond the brief's table.
  it.each([
    ["/\\evil.example/app/planos"],
    ["\\\\evil.example/app/planos"],
    ["/\t/evil.example/app/planos"],
    ["/\n/evil.example/app/planos"],
    ["/app/planos\n"],
    ["/%252F%252Fevil.example/app/planos"],
    ["/%5Cevil.example/app/planos"],
    ["javascript:alert(1)//app/planos"],
    ["javascript:/app/planos"],
    ["/app/planos/../billing"],
    ["/app/planosx"],
    ["/app/planos/extra"],
    [""],
    [undefined],
  ])("rejects hostile next %j", (raw) => {
    expect(plansDestination(raw)).toBeNull();
  });

  it("never echoes the raw input: unknown keys and hash are rebuilt away", () => {
    expect(plansDestination("/app/planos?plan=precheck_basic&catalog=precheck_basic,evil&x=1#frag"))
      .toBe("/app/planos?plan=precheck_basic&catalog=precheck_basic");
    expect(plansDestination("/app/planos?plan=precheck_basic&precheck_template_slug=cardiologia"))
      .toBe("/app/planos?plan=precheck_basic&catalog=precheck_basic");
  });
});

describe("offer plans vs the signup wizard", () => {
  it("the purchasable wizard plans are exactly the offer plans", () => {
    for (const plan of OFFER_PLAN_IDS) {
      expect(resolvePlan(q(`plan=${plan}`))?.planId, plan).toBe(plan);
    }
  });
});
