// consent.ts — the privacy confirmation a buyer gives AFTER subscribing, on
// /checkout/sucesso (TASK-115). The signup itself shows no privacy text.

import { normalizeBrainMessageUrl } from "@/lib/console-return";

// Date of the privacy text being accepted; brain-api records it as sent.
export const PRIVACY_VERSION = "2026-12-07";

// The longest "Aceitar e entrar" waits for the acceptance to be recorded.
const ACCEPT_TIMEOUT_MS = 5000;

// The policy lives on the Portal. The link is built from the configured base
// only, never from anything in the page URL; null when that base is unusable.
export function privacyPolicyHref(baseUrl: string | null | undefined): string | null {
  const base = normalizeBrainMessageUrl(baseUrl);
  return base === null ? null : `${base}/privacidade/`;
}

// Records the acceptance, then enters the portal. These are paying customers: a
// call that fails, or never answers, still lets them in.
export async function acceptThenEnter(
  accept: () => Promise<unknown>,
  enter: () => void,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ACCEPT_TIMEOUT_MS);
  });
  // The async wrapper turns a synchronous throw into a rejection as well.
  const attempt = (async () => {
    await accept();
  })().catch(() => {});
  await Promise.race([attempt, timeout]);
  clearTimeout(timer);
  enter();
}
