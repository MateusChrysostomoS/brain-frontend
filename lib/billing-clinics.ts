// Which clinics /app/billing offers to switch between, and who sees a clinic's billing
// (TASK-116). brain-api stays the authority: choosing a clinic goes through
// POST /auth/account/select (via `?vinculo=`, see clinic-session.ts) and every payment
// route checks the role again.
import type { Entitlements, PersonalMembership, Session } from "./manage-api";

export type BillingClinic = { userId: string; clinicName: string };

function activeClinics(memberships: PersonalMembership[]): BillingClinic[] {
  const clinics: BillingClinic[] = [];
  for (const m of memberships) {
    if (m.status === "active" && m.userId) clinics.push({ userId: m.userId, clinicName: m.clinicName });
  }
  return clinics;
}

// Empty means "show no selector": a legacy session, a single clinic, a failed list, or a
// list that does not contain the clinic on screen (another account's leftover cookie).
export async function readBillingClinics(
  session: Session,
  listMemberships: () => Promise<PersonalMembership[]>,
): Promise<BillingClinic[]> {
  if (!session.accountUserId) return [];
  try {
    const clinics = activeClinics(await listMemberships());
    const current = clinics.some((c) => c.userId === session.accountUserId);
    return current && clinics.length > 1 ? clinics : [];
  } catch {
    return [];
  }
}

export function billingClinicHref(userId: string): string {
  return `/app/billing?${new URLSearchParams({ vinculo: userId })}`;
}

export function firstActiveClinic(memberships: PersonalMembership[]): string | null {
  return activeClinics(memberships)[0]?.userId ?? null;
}

// The server's `can_manage_billing` is also false for a manager of a TEST clinic (no
// payments there), so a manager's own claims still show the plan. A secretary never.
export function canSeeBilling(session: Session, ent: Pick<Entitlements, "canManageBilling">): boolean {
  if (ent.canManageBilling === true) return true;
  if (session.role === "secretary") return false;
  return Boolean(session.isOwner || session.isManager) || session.role === "manager" || session.role === "tenant_owner";
}
