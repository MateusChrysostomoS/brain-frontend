// Landing on an in-page address ("/#planos") while the page is still growing.
//
// The pinned acts of the landing (PinnedAct) are built on the first scroll, and
// the browser's own jump to the hash IS that first scroll. Building them makes
// the page ~10,000px taller above the target, and ScrollTrigger.refresh() cancels
// the smooth scroll and puts the old position back: the visitor stopped halfway.
// The keeper holds the target and goes back to it each time the page changes
// size, until the visitor does anything. DOM wiring: AnchorLanding.tsx.

export type AnchorPage = {
  /** Full height of the document. */
  height: () => number;
  /** Current scroll position. */
  y: () => number;
  /** Scroll position that shows the target, already clamped to the page. */
  goal: () => number;
  /** Moves there at once, without animation. */
  jump: (y: number) => void;
};

// Sub-pixel layouts round differently on each side.
const NEAR = 2;

export class AnchorKeeper {
  private holding = false;
  /** Page height when the scroll last came to rest on the target; null before that. */
  private restedAt: number | null = null;

  constructor(private page: AnchorPage) {}

  hold() {
    this.holding = true;
    this.restedAt = null;
  }

  release() {
    this.holding = false;
  }

  /** The page may have changed size: go (back) to the target. */
  align() {
    if (this.holding && !this.there()) this.page.jump(this.page.goal());
  }

  /**
   * The scroll stopped. Off the target with the page height unchanged since the
   * last rest on it, that was the visitor (scrollbar, find in page, screen
   * reader): let go. Otherwise the browser's own animation was cut or overshot.
   * Judged at rest only: the tail of a smooth scroll still moves the page a few
   * pixels after a jump, and that is not the visitor.
   */
  onRest() {
    if (!this.holding) return;
    if (this.there()) this.restedAt = this.page.height();
    else if (this.restedAt === this.page.height()) this.release();
    else this.align();
  }

  private there() {
    return Math.abs(this.page.y() - this.page.goal()) <= NEAR;
  }
}

/** Whether opening the page should take the visitor to the address' hash. */
export function shouldLandOnOpen(open: {
  hash: string;
  /** PerformanceNavigationTiming.type; reload and back_forward restore a position. */
  navigation: string | undefined;
  /** The visitor scrolled, touched or typed before this script ran. */
  touched: boolean;
  /** Reached by back/forward inside the app. */
  traversed: boolean;
}): boolean {
  if (open.hash.length < 2 || open.touched || open.traversed) return false;
  return open.navigation !== "reload" && open.navigation !== "back_forward";
}

/** The hash of a link that points inside the current page, or "". */
export function samePageHash(href: string, here: string): string {
  try {
    const to = new URL(href);
    const from = new URL(here);
    return to.origin === from.origin && to.pathname === from.pathname && to.hash.length > 1 ? to.hash : "";
  } catch {
    return "";
  }
}
