// plans-access.ts — how /login signs a buyer in on the plans path (/app/planos).
//
// The legacy clinic login (POST /auth/token) refuses every account with more than
// one clinic, so the plans path uses the account login (POST /auth/account/login),
// which works for all accounts and opens no clinic; /app/planos picks the clinic.
// Only the two answers below mean "this account cannot use the account login" and
// justify retrying with the legacy login. A wrong password (401) or a rate limit
// (429) must surface as-is, never trigger a second password attempt.

export function shouldUseLegacyLogin(status: number, detail: string): boolean {
  return (
    (status === 503 && detail === "staff_account_not_enabled") ||
    (status === 409 && detail === "requires_password_change")
  );
}
