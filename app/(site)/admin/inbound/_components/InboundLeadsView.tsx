"use client";

// "Cadastros" tab of /admin/inbound: people who confirmed their e-mail at signup,
// whether or not they finished paying. These are personal data: never logged, never put
// in a URL or in storage — which is why e-mail and phone are plain text here, not
// mailto:/tel: links. List state and its race rules live in lib/inbound-leads.ts.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useReducer, useRef, type ReactNode } from "react";

import { StatusBadge, type BadgeTone } from "../../../_components/StatusBadge";
import { clearSession, isSessionExpired } from "../../../_components/usePortalGuard";
import { billingPlanLabel } from "@/lib/billing-copy";
import {
  CONTACT_LABEL,
  INBOUND_PAGE_SIZE,
  INITIAL_LEAD_LIST,
  STAGE_LABEL,
  contactActions,
  leadListReducer,
  type LeadListFilter,
} from "@/lib/inbound-leads";
import {
  adminDeleteInboundLead,
  adminListInboundLeads,
  adminPatchInboundLead,
  type AdminInboundLead,
  type InboundContactStatus,
  type InboundLeadStage,
  type Session,
} from "@/lib/manage-api";
import { ADDON_SUMMARY_LABEL } from "@/lib/signup-addon-labels";

const STAGE_FILTERS: { stage?: InboundLeadStage; label: string }[] = [
  { stage: undefined, label: "Todos" },
  ...(Object.keys(STAGE_LABEL) as InboundLeadStage[]).map((stage) => ({
    stage,
    label: STAGE_LABEL[stage],
  })),
];

const STAGE_TONE: Record<InboundLeadStage, BadgeTone> = {
  verified: "blue",
  checkout_started: "amber",
  subscribed: "green",
  paid: "green",
  lost: "muted",
};

const CONTACT_TONE: Record<InboundContactStatus, BadgeTone> = {
  new: "blue",
  contacted: "amber",
  converted: "green",
  dismissed: "muted",
};

// Deleting a lead removes ONLY the lead row (SPEC §10.6): an account or clinic the
// person created stays and is erased separately, so the text must not promise more.
const DELETE_CONFIRM =
  "Remover este cadastro da lista de leads? Se a pessoa criou conta ou clínica, esses dados continuam e precisam ser apagados à parte. Isso não pode ser desfeito.";

// A catalog id is a plan or an add-on; only one that is neither gets the generic plan text.
function catalogLabel(id: string): string {
  return ADDON_SUMMARY_LABEL[id] ?? billingPlanLabel(id);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function InboundLeadsView({ session }: { session: Session }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(leadListReducer, INITIAL_LEAD_LIST);
  const requestRef = useRef(0);

  const leaveIfExpired = useCallback(
    (error: unknown): boolean => {
      if (!isSessionExpired(error)) return false;
      clearSession();
      router.replace("/login");
      return true;
    },
    [router],
  );

  // skip = 0 replaces the list (new filter); skip > 0 appends the next page.
  const load = useCallback(
    async (filter: LeadListFilter, skip: number) => {
      const requestId = ++requestRef.current;
      dispatch({ type: "request", requestId, filter, append: skip > 0 });
      try {
        const page = await adminListInboundLeads(session, {
          ...filter,
          skip,
          limit: INBOUND_PAGE_SIZE,
        });
        dispatch({ type: "page", requestId, page });
      } catch (error) {
        if (!leaveIfExpired(error)) dispatch({ type: "requestFailed", requestId });
      }
    },
    [session, leaveIfExpired],
  );

  useEffect(() => {
    void load(INITIAL_LEAD_LIST.filter, 0);
  }, [load]);

  async function changeContact(id: string, status: InboundContactStatus) {
    dispatch({ type: "mutationStarted", id });
    try {
      const lead = await adminPatchInboundLead(session, id, status);
      dispatch({ type: "patched", lead });
    } catch (error) {
      if (leaveIfExpired(error)) return;
      const message = "Não foi possível atualizar o contato. Tente novamente.";
      dispatch({ type: "mutationFailed", id, message });
    }
  }

  async function deleteLead(id: string) {
    if (!window.confirm(DELETE_CONFIRM)) return;
    dispatch({ type: "mutationStarted", id });
    try {
      await adminDeleteInboundLead(session, id);
      dispatch({ type: "removed", id });
    } catch (error) {
      if (leaveIfExpired(error)) return;
      const message = "Não foi possível excluir o cadastro. Tente novamente.";
      dispatch({ type: "mutationFailed", id, message });
    }
  }

  const { filter, items, hasMore, loading, failed, busyIds, rowErrors } = state;

  return (
    <>
      <div className="portal-toolbar" role="tablist" aria-label="Filtrar cadastros por etapa">
        {STAGE_FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            role="tab"
            aria-selected={filter.stage === f.stage}
            className={`portal-filter-pill${filter.stage === f.stage ? " active" : ""}`}
            onClick={() => void load({ ...filter, stage: f.stage }, 0)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 16, fontSize: 13.5, color: "var(--ink-soft)" }}>
        <input
          type="checkbox"
          checked={filter.abandoned}
          onChange={(e) => void load({ ...filter, abandoned: e.target.checked }, 0)}
        />
        Só quem não finalizou
      </label>

      {items === null ? (
        failed ? (
          <div className="portal-error" role="alert">Não foi possível carregar os cadastros.</div>
        ) : (
          <div className="portal-loading">
            <div className="portal-spinner" aria-hidden="true" />
            <div>Carregando…</div>
          </div>
        )
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {items.length === 0 && !hasMore && (
            <div className="ptable-wrap">
              <div className="portal-state">Nenhum cadastro encontrado.</div>
            </div>
          )}
          {items.map((lead) => (
            <SignupCard
              key={lead.id}
              lead={lead}
              busy={busyIds.includes(lead.id)}
              // A delete shifts the offsets, so it never overlaps a "Carregar mais".
              deleteLocked={loading}
              error={rowErrors[lead.id]}
              onContactChange={changeContact}
              onDelete={deleteLead}
            />
          ))}
          {failed && (
            <div className="portal-error" role="alert">Não foi possível carregar mais cadastros.</div>
          )}
          {hasMore && (
            <button
              type="button"
              className="btn btn--outline btn--sm"
              style={{ justifySelf: "center" }}
              disabled={loading || busyIds.length > 0}
              onClick={() => void load(filter, items.length)}
            >
              {loading ? "Carregando…" : "Carregar mais"}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function SignupCard({
  lead,
  busy,
  deleteLocked,
  error,
  onContactChange,
  onDelete,
}: {
  lead: AdminInboundLead;
  busy: boolean;
  deleteLocked: boolean;
  error?: string;
  onContactChange: (id: string, status: InboundContactStatus) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <article className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <h3 className="h-card" style={{ fontSize: 16.5, marginBottom: 2 }}>
            {lead.name}
          </h3>
          <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>{lead.email}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <StatusBadge tone={STAGE_TONE[lead.stage] ?? "muted"}>
            {STAGE_LABEL[lead.stage] ?? lead.stage}
          </StatusBadge>
          {lead.abandoned && <StatusBadge tone="red">Não finalizou</StatusBadge>}
        </div>
      </div>

      <dl style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px", margin: "12px 0 0" }}>
        <Detail label="Clínica">{lead.clinic_name || "—"}</Detail>
        <Detail label="Telefone">{lead.phone || "—"}</Detail>
        <Detail label="Produtos">
          {lead.catalog_ids.map(catalogLabel).join(", ") || "—"}
        </Detail>
        <Detail label="Criado em">{formatDate(lead.created_at)}</Detail>
        <Detail label="Última atividade">{formatDate(lead.last_activity_at)}</Detail>
      </dl>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
        <StatusBadge tone={CONTACT_TONE[lead.contact_status] ?? "muted"}>
          {CONTACT_LABEL[lead.contact_status] ?? lead.contact_status}
        </StatusBadge>
        {contactActions(lead.contact_status).map((action) => (
          <button
            key={action.status}
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => onContactChange(lead.id, action.status)}
            disabled={busy}
          >
            {action.label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn--outline btn--sm"
          style={{ marginLeft: "auto", color: "var(--al-red-ink)" }}
          onClick={() => onDelete(lead.id)}
          disabled={busy || deleteLocked}
        >
          Excluir (LGPD)
        </button>
      </div>

      {error && (
        <div className="portal-error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
    </article>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--ink-faint)", display: "inline" }}>
        {label}:{" "}
      </dt>
      <dd style={{ display: "inline", fontSize: 13, color: "var(--ink)" }}>{children}</dd>
    </div>
  );
}
