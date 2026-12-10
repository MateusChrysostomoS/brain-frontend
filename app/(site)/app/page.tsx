"use client";

// AppPage - keeps existing account links working after retirement of the product dashboard.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AppPage() {
  const router = useRouter();
  // The query goes along: the checkout returns here with ?checkout=success.
  useEffect(() => { router.replace("/app/billing" + window.location.search); }, [router]);
  return <div className="portal-loading" aria-live="polite">Carregando assinatura…</div>;
}
