import { describe, expect, it } from "vitest";
import { PUBLISHED_DEMO_HREF, portalDemoHref } from "../portal-login";

import { LOCAL_LOGIN_PATH, portalLoginHref } from "../portal-login";

describe("portalLoginHref", () => {
  it("points at the portal's login page", () => {
    expect(portalLoginHref("https://portal.example.com")).toBe("https://portal.example.com/login/");
  });

  it("does not double the slash when the base ends with one", () => {
    expect(portalLoginHref("https://portal.example.com/")).toBe("https://portal.example.com/login/");
  });

  it.each([[""], ["   "], [null], [undefined], ["not a url"], ["javascript:alert(1)"], ["https://user:pw@portal.example.com"]])(
    "falls back to this app's own login for %j",
    (base) => {
      expect(portalLoginHref(base)).toBe(LOCAL_LOGIN_PATH);
    },
  );
});

describe("portalDemoHref", () => {
  it("opens /demo on the portal", () => {
    expect(portalDemoHref("https://portal.exemplo.com.br/")).toBe("https://portal.exemplo.com.br/demo/");
  });

  it("falls back to the published demo when the base is empty", () => {
    expect(portalDemoHref("")).toBe(PUBLISHED_DEMO_HREF);
  });
});
