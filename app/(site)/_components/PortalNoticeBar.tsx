"use client";

// PortalNoticeBar — the notices every account screen shows under the header (TASK-119):
// today "the pré-consultas ran out", tomorrow whatever else brain-api's GET /notices
// answers. The server says what happened; lib/portal-notices.ts says it in Portuguese.
// Fetched once per screen; a failed fetch shows nothing (getPortalNotices resolves []).

import { useEffect, useState } from "react";
import Link from "next/link";
import { getPortalNotices, type Session } from "@/lib/manage-api";
import { portalNotices, type PortalNotice } from "@/lib/portal-notices";

type PortalNoticeBarProps = {
  session: Session;
  // Whether this person can pay for the clinic (gets the button) or must ask someone.
  canBuy: boolean;
  billingHref: string;
};

export function PortalNoticeBar({ session, canBuy, billingHref }: PortalNoticeBarProps) {
  const [notices, setNotices] = useState<PortalNotice[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getPortalNotices(session).then((wires) => {
      if (!cancelled) setNotices(portalNotices(wires, { canBuy, billingHref }));
    });
    return () => {
      cancelled = true;
    };
    // Refetch only if the token identity actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.token, canBuy, billingHref]);

  if (notices.length === 0) return null;

  return (
    <>
      {notices.map((notice) => (
        <div
          key={notice.code}
          role={notice.tone === "urgent" ? "alert" : "status"}
          className={`portal-banner portal-notice portal-notice--${notice.tone}`}
        >
          <p className="portal-notice-text">
            <span className="portal-banner-strong">{notice.title}.</span> {notice.body}
          </p>
          {notice.action && (
            <Link href={notice.action.href} className="portal-notice-action">
              {notice.action.label}
            </Link>
          )}
        </div>
      ))}
    </>
  );
}
