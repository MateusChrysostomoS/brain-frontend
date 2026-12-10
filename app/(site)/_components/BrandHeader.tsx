// BrandHeader — the bare "Brain" lockup on top of the purchase funnel's
// single-card screens (/assinar, /cadastro).

import Link from "next/link";
import { BrandGlyph } from "./BrandGlyph";

export function BrandHeader() {
  return (
    <header className="container" style={{ padding: "24px 0" }}>
      <Link href="/" className="brand-mark" aria-label="Brain — início">
        <BrandGlyph size={32} />
        <span className="wordmark">Brain</span>
      </Link>
    </header>
  );
}
