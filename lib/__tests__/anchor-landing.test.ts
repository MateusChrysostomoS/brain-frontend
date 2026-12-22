import { describe, expect, it } from "vitest";
import { AnchorKeeper, samePageHash, shouldLandOnOpen } from "../anchor-landing";

// A page reduced to what the keeper reads: how tall it is, where the target sits
// and where the visitor is. The browser clamps the scroll, so the fake does too.
function fakePage({ height = 9000, target = 4000, view = 900 } = {}) {
  const page = {
    y: 0,
    height,
    target,
    jumps: 0,
    keeper: null as unknown as AnchorKeeper,
    /** The pinned acts above the target are built: everything below moves down. */
    grow(px: number) {
      page.height += px;
      page.target += px;
    },
  };
  page.keeper = new AnchorKeeper({
    height: () => page.height,
    y: () => page.y,
    goal: () => Math.min(page.target, page.height - view),
    jump: (y) => {
      page.y = y;
      page.jumps += 1;
    },
  });
  return page;
}

describe("AnchorKeeper", () => {
  it("lands on the target again when the page grows above it", () => {
    const p = fakePage();
    p.keeper.hold();
    p.keeper.align();
    expect(p.y).toBe(4000);

    // GSAP builds the first act: the page grows and the old position is restored
    p.grow(5000);
    p.keeper.align();
    p.keeper.onRest();
    expect(p.y).toBe(9000);

    p.grow(4800);
    p.keeper.align();
    p.keeper.onRest();
    expect(p.y).toBe(13800);
  });

  it("recovers a smooth scroll cut halfway by the growth", () => {
    const p = fakePage();
    p.keeper.hold();
    p.y = 700; // still animating
    p.grow(9800);
    p.keeper.align();
    expect(p.y).toBe(13800);
  });

  it("goes back when the tail of the browser's animation pushes past the target", () => {
    const p = fakePage();
    p.keeper.hold();
    p.keeper.align();
    p.y = 4007; // measured in Chrome: a few pixels, one frame after the jump
    p.keeper.onRest();
    expect(p.y).toBe(4000);
    p.keeper.onRest();
    p.grow(9800);
    p.keeper.align();
    expect(p.y).toBe(13800);
  });

  it("never moves the page again once the visitor acts", () => {
    const p = fakePage();
    p.keeper.hold();
    p.keeper.align();
    p.keeper.release();
    p.grow(5000);
    p.keeper.align();
    expect(p.y).toBe(4000);
    expect(p.jumps).toBe(1);
  });

  it("lets go when the page scrolls away with no layout change (scrollbar, find in page)", () => {
    const p = fakePage();
    p.keeper.hold();
    p.keeper.align();
    p.keeper.onRest();
    p.y = 2500;
    p.keeper.onRest();
    p.grow(5000);
    p.keeper.align();
    expect(p.y).toBe(2500);
  });

  it("does nothing until it holds a target, and does not jump when already there", () => {
    const p = fakePage();
    p.keeper.align();
    expect(p.jumps).toBe(0);
    p.y = 4000;
    p.keeper.hold();
    p.keeper.align();
    expect(p.jumps).toBe(0);
  });
});

describe("shouldLandOnOpen", () => {
  const open = { hash: "#planos", navigation: "navigate", touched: false, traversed: false };

  it("lands on a direct open", () => {
    expect(shouldLandOnOpen(open)).toBe(true);
  });

  it("leaves the browser's own restoration alone on reload and back/forward", () => {
    expect(shouldLandOnOpen({ ...open, navigation: "reload" })).toBe(false);
    expect(shouldLandOnOpen({ ...open, navigation: "back_forward" })).toBe(false);
    expect(shouldLandOnOpen({ ...open, traversed: true })).toBe(false);
  });

  it("stays out when the visitor moved before the script ran, or there is no hash", () => {
    expect(shouldLandOnOpen({ ...open, touched: true })).toBe(false);
    expect(shouldLandOnOpen({ ...open, hash: "" })).toBe(false);
    expect(shouldLandOnOpen({ ...open, hash: "#" })).toBe(false);
  });
});

describe("samePageHash", () => {
  const here = "https://brainai.com.br/?intencao=nova-clinica";

  it("reads the hash of a link to this page, written either way", () => {
    expect(samePageHash("https://brainai.com.br/?intencao=nova-clinica#planos", here)).toBe("#planos");
    expect(samePageHash("https://brainai.com.br/#planos", here)).toBe("#planos");
  });

  it("ignores other pages, other sites and links without a hash", () => {
    expect(samePageHash("https://brainai.com.br/precheck/#faq", here)).toBe("");
    expect(samePageHash("https://portal.brainai.com.br/#planos", here)).toBe("");
    expect(samePageHash("https://brainai.com.br/", here)).toBe("");
    expect(samePageHash("not a url", here)).toBe("");
  });
});
