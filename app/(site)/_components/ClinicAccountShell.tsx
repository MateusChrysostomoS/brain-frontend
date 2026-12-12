"use client";

// ClinicAccountShell - shared profile and billing navigation for clinic accounts.
import { useRouter } from "next/navigation";
import { BackToAdminButton } from "./BackToAdminButton";
import { PortalNoticeBar } from "./PortalNoticeBar";
import { PortalShell, type PortalNavItem } from "./PortalShell";
import { useImpersonation } from "./useImpersonation";
import { usePortalGuard } from "./usePortalGuard";
import { logout } from "@/lib/manage-api";
import { billingClinicHref, canSeeBilling } from "@/lib/billing-clinics";
import "./ClinicAccountShell.css";

const ACCOUNT_NAV: PortalNavItem[] = [
  { href: "/doctor/perfil", label: "Meu Perfil", icon: "user" },
  { href: "/app/billing", label: "Cobrança", icon: "note" },
];

export default function ClinicAccountShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { session, ready } = usePortalGuard(["doctor", "manager", "secretary", "tenant_owner", "tenant_staff"]);
  const { impersonation } = useImpersonation();

  function handleLogout() {
    void logout();
    router.push("/login");
  }

  if (!ready || !session) {
    return (
      <div className="portal-loading" aria-live="polite">
        <div className="portal-spinner" aria-hidden="true" />
        <div>Carregando…</div>
      </div>
    );
  }

  const billingHref = session.accountUserId ? billingClinicHref(session.accountUserId) : "/app/billing";

  return (
    <div className="clinic-account">
    <PortalShell
      portalLabel="Clínica"
      userLabel={impersonation ? impersonation.clinicName : session.email}
      nav={ACCOUNT_NAV.map(item => item.href === "/app/billing" ? { ...item, href: billingHref } : item)}
      onLogout={handleLogout}
      headerActions={<BackToAdminButton />}
      banner={
        // Who can pay gets the button; the server's own rule is unknown here, so the
        // session's claims decide (a secretary is told who to ask).
        <PortalNoticeBar session={session} canBuy={canSeeBilling(session, {})} billingHref={billingHref} />
      }
    >
      {children}
    </PortalShell>
    </div>
  );
}
