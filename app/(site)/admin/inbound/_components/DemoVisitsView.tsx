"use client";

// "Usaram o demo" tab of /admin/inbound (TASK-126): who used the Portal's public demo, and how far they
// got. The names are whatever the visitor typed, so they are plain text here, never a link. What they
// configured is not stored anywhere, so there is nothing else to show.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { StatusBadge, type BadgeTone } from "../../../_components/StatusBadge";
import { clearSession, isSessionExpired } from "../../../_components/usePortalGuard";
import {
  adminDeleteDemoVisit,
  adminListDemoVisits,
  type AdminDemoVisit,
  type DemoVisitStage,
  type Session,
} from "@/lib/manage-api";

export const DEMO_VISITS_PAGE_SIZE = 50;

const STAGE: Record<DemoVisitStage, { label: string; tone: BadgeTone }> = {
  configuring: { label: "Configurou a clínica", tone: "blue" },
  conversation: { label: "Testou a conversa", tone: "amber" },
  complete: { label: "Viu o painel completo", tone: "green" },
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function DemoVisitsView({ session }: { session: Session }) {
  const router = useRouter();
  const [items, setItems] = useState<AdminDemoVisit[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  // One call at a time (every button waits for `busy`), so no answer can arrive out of order.
  const run = useCallback(
    async (work: () => Promise<void>, message: string) => {
      setBusy(true);
      setError(null);
      try {
        await work();
      } catch (e) {
        if (isSessionExpired(e)) {
          clearSession();
          router.replace("/login");
        } else if (alive.current) setError(message);
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [router],
  );

  const load = useCallback(
    (skip: number) =>
      run(async () => {
        const page = await adminListDemoVisits(session, { skip, limit: DEMO_VISITS_PAGE_SIZE });
        if (!alive.current) return;
        // A visit registered meanwhile pushes the pages down: never show the same one twice.
        setItems((prev) => {
          const known = skip > 0 ? (prev ?? []) : [];
          return [...known, ...page.items.filter((v) => !known.some((k) => k.id === v.id))];
        });
        setTotal(page.total);
      }, "Não foi possível carregar quem usou o demo."),
    [run, session],
  );

  useEffect(() => {
    alive.current = true;
    void load(0);
    return () => {
      alive.current = false;
    };
  }, [load]);

  const remove = (id: string) => {
    if (!window.confirm("Excluir este registro? Isso não pode ser desfeito.")) return;
    void run(async () => {
      await adminDeleteDemoVisit(session, id);
      if (!alive.current) return;
      setItems((prev) => prev?.filter((v) => v.id !== id) ?? null);
      setTotal((n) => n - 1);
    }, "Não foi possível excluir o registro. Tente novamente.");
  };

  const hasMore = items !== null && items.length < total;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {items?.length === 0 && !hasMore && (
        <div className="ptable-wrap">
          <div className="portal-state">Ninguém usou o demo ainda.</div>
        </div>
      )}
      {items?.map((visit) => (
        <article key={visit.id} className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <h3 className="h-card" style={{ fontSize: 16.5, marginBottom: 2 }}>{visit.clinic_name}</h3>
              <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                {visit.visitor_name || "Sem nome"} · {formatDateTime(visit.last_seen_at)}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <StatusBadge tone={STAGE[visit.stage]?.tone ?? "muted"}>{STAGE[visit.stage]?.label ?? visit.stage}</StatusBadge>
              {visit.clicked_buy && <StatusBadge tone="green">Clicou em Quero a minha</StatusBadge>}
              <button
                type="button"
                className="btn btn--outline btn--sm"
                style={{ color: "var(--al-red-ink)" }}
                onClick={() => remove(visit.id)}
                disabled={busy}
              >
                Excluir (LGPD)
              </button>
            </div>
          </div>
        </article>
      ))}
      {error && <div className="portal-error" role="alert">{error}</div>}
      {items === null && busy && (
        <div className="portal-loading">
          <div className="portal-spinner" aria-hidden="true" />
          <div>Carregando…</div>
        </div>
      )}
      {(hasMore || (items === null && error)) && (
        <button
          type="button"
          className="btn btn--outline btn--sm"
          style={{ justifySelf: "center" }}
          disabled={busy}
          onClick={() => void load(items?.length ?? 0)}
        >
          {busy ? "Carregando…" : error ? "Tentar de novo" : "Carregar mais"}
        </button>
      )}
    </div>
  );
}
