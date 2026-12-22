"use client";

// AnchorLanding — makes "/#planos" (opened directly or clicked in the page) end on
// its section even though the pinned acts above it are built after the scroll
// starts. The rules live in lib/anchor-landing.ts; this is only the DOM wiring.
//
// Any wheel, touch, click or key from the visitor ends the correction for good.
// Reload and back/forward are left to the browser's scroll restoration.
// Renders only a tiny inline script: it notes input that happens before
// hydration, which on a slow connection is seconds after the page shows.

import { useEffect } from "react";
import { AnchorKeeper, samePageHash, shouldLandOnOpen } from "@/lib/anchor-landing";

const INPUT_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

// No scroll event for this long means the scroll stopped ("scrollend" is missing in
// older Safari).
const REST_MS = 150;

const NOTE_EARLY_INPUT = `${JSON.stringify(INPUT_EVENTS)}.forEach(function(e){addEventListener(e,function(){window.__visitorActed=1},{once:true,passive:true,capture:true})})`;

// Across client-side navigations the document (and its navigation type) stays the
// same, so a second mount needs to know how it was reached: link or back/forward.
let mountedBefore = false;
let traversed = false;

function watchTraversal() {
  window.addEventListener("popstate", () => (traversed = true));
  window.addEventListener("click", () => (traversed = false), { capture: true });
}

function findTarget(hash: string): HTMLElement | null {
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null; // malformed escape in the address
  }
}

export function AnchorLanding() {
  useEffect(() => {
    const root = document.documentElement;
    let target: HTMLElement | null = null;

    const keeper = new AnchorKeeper({
      height: () => root.scrollHeight,
      y: () => window.scrollY,
      // same place the browser's own jump uses: both CSS offsets clear the header
      goal: () => {
        if (!target) return window.scrollY;
        const offset =
          (parseFloat(getComputedStyle(root).scrollPaddingTop) || 0) +
          (parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
        const top = window.scrollY + target.getBoundingClientRect().top - offset;
        return Math.max(0, Math.min(top, root.scrollHeight - root.clientHeight));
      },
      jump: (top) => window.scrollTo({ top, behavior: "instant" }),
    });

    const release = () => keeper.release();
    let resting: ReturnType<typeof setTimeout> | undefined;
    const waitForRest = () => {
      clearTimeout(resting);
      resting = setTimeout(() => keeper.onRest(), REST_MS);
    };
    // capture + after pointerdown/keydown: the click that asks for the section
    // must not be the one that lets go of it
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      const next = link && findTarget(samePageHash(link.href, window.location.href));
      if (!next) return;
      target = next;
      keeper.hold(); // the browser scrolls; this only steps in if that is cut short
    };

    INPUT_EVENTS.forEach((e) => window.addEventListener(e, release, { passive: true, capture: true }));
    window.addEventListener("scroll", waitForRest, { passive: true });
    window.addEventListener("click", onClick, { capture: true });

    const firstMount = !mountedBefore;
    if (firstMount) {
      mountedBefore = true;
      watchTraversal();
    }
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const land = shouldLandOnOpen({
      hash: window.location.hash,
      navigation: firstMount ? navigation?.type : "navigate",
      touched: firstMount && "__visitorActed" in window,
      traversed,
    });
    if (land) {
      target = findTarget(window.location.hash);
      if (target) {
        keeper.hold();
        keeper.align();
        waitForRest();
      }
    }

    // Runs after layout and before paint, so a correction is never seen as a jump.
    let first = true;
    const resize = new ResizeObserver(() => {
      if (!first) {
        keeper.align();
        waitForRest();
      }
      first = false; // observe() reports the current size once
    });
    resize.observe(document.body);

    return () => {
      INPUT_EVENTS.forEach((e) => window.removeEventListener(e, release, { capture: true }));
      window.removeEventListener("scroll", waitForRest);
      window.removeEventListener("click", onClick, { capture: true });
      clearTimeout(resting);
      resize.disconnect();
    };
  }, []);

  return <script dangerouslySetInnerHTML={{ __html: NOTE_EARLY_INPUT }} />;
}
