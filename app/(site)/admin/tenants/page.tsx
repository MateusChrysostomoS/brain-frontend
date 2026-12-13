"use client";

// /admin/tenants — tenants table + tenant detail (RBAC task 3B).
// Detail is addressed by ?id=<uuid> (not a [id] segment) because brain-frontend is a
// static export, which cannot pre-render arbitrary dynamic params; this matches the
// repo's existing /summary?id= convention. The detail view edits entitlements inline
// via PATCH. No credentials fields are shown (there are none on a tenant).
//
// The list also carries an inline "Criar clínica" panel (same inline-panel pattern as
// /admin/users, not a modal) over POST /admin/tenants: an active clinic with the
// admin-chosen products and no Stripe link at all.
//
// TASK-118: there is no "test clinic" flag on the server any more. A clinic never pays
// only while its id is in the env list APPOINTMENT_BILLING_EXCLUDED_TENANT_IDS (brain-api
// and secretarIA worker), which only an operator can edit in the panel. So the
// "Clínica de teste" toggles here just open BillingExclusionModal with the id to copy.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

import { BrandIcon } from "../../_components/BrandIcon";
import { Modal } from "../../_components/Modal";
import { Notice } from "../../_components/Notice";
import { ProductMark, StatusBadge, type BadgeTone } from "../../_components/StatusBadge";
import {
  clearSession,
  describeApiError,
  isSessionExpired,
  usePortalGuard,
} from "../../_components/usePortalGuard";
import {
  EMPTY_CREATE_TENANT_FORM,
  submitCreateTenant,
  type CreateTenantForm,
} from "./lib/create-tenant";
import {
  contactEmailChanged,
  describeContactEmailError,
  describeContactEmailLoadError,
  describeContactEmailSaved,
  describeCurrentContactEmail,
  isSecretariaRecordMissing,
  parseContactEmailInput,
  SECRETARIA_RECORD_MISSING_TEXT,
} from "./lib/contact-email";
import {
  describeBlockedReason,
  describeCapacityError,
  describeUsage,
  parseCapacityInput,
} from "./lib/professional-capacity";
import { paymentMarks } from "./lib/payment-marks";
import {
  adminCreateTenant,
  adminDeleteTenant,
  adminGetProfessionalCapacity,
  adminGetTenant,
  adminListTenants,
  adminPatchEntitlements,
  adminSetProfessionalCapacity,
  getTenantContactEmail,
  patchTenantContactEmail,
  type AdminTenant,
  type AdminTenantDetail,
  type EntitlementAdmin,
  type ProfessionalCapacity,
  type Session,
  type TenantContactEmail,
} from "@/lib/manage-api";
import { WHATSAPP_ENABLED } from "@/lib/whatsapp-flag";

// Entitlement status → badge tone.
const STATUS_TONE: Record<string, BadgeTone> = {
  active: "green",
  trialing: "blue",
  past_due: "amber",
  canceled: "red",
  inactive: "muted",
};

function statusBadge(status: string) {
  return <StatusBadge tone={STATUS_TONE[status] ?? "muted"}>{status}</StatusBadge>;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function TenantsPage() {
  return (
    <Suspense fallback={null}>
      <TenantsInner />
    </Suspense>
  );
}

function TenantsInner() {
  const search = useSearchParams();
  const id = search.get("id");
  const { session, ready } = usePortalGuard(["admin"]);

  if (!ready || !session) return null;
  return id ? (
    <TenantDetail session={session} tenantId={id} />
  ) : (
    <TenantsTable session={session} />
  );
}

// --- List ------------------------------------------------------------------

function TenantsTable({ session }: { session: Session }) {
  const router = useRouter();
  const [items, setItems] = useState<AdminTenant[] | null>(null);
  const [error, setError] = useState(false);
  // The clinic pending a delete-confirmation (null = modal closed).
  const [toDelete, setToDelete] = useState<AdminTenant | null>(null);
  // Transient success line shown after a delete, e.g. "Clínica X excluída."
  const [notice, setNotice] = useState<string | null>(null);

  // Whether any list load has succeeded (read by the refresh's error path).
  const loadedRef = useRef(false);

  // Shared by the first load and the post-create refresh. `isCancelled` lets the
  // effect drop a response that lands after unmount.
  const load = useCallback(
    (isCancelled: () => boolean = () => false) =>
      adminListTenants(session, 0, 100)
        .then((page) => {
          if (isCancelled()) return;
          loadedRef.current = true;
          setItems(page.items);
          setError(false);
        })
        .catch((e) => {
          if (isCancelled()) return;
          if (isSessionExpired(e)) {
            clearSession();
            router.replace("/login");
            return;
          }
          // A failed post-create refresh must not hide a list that already loaded.
          if (!loadedRef.current) setError(true);
        }),
    [session, router],
  );

  useEffect(() => {
    let cancelled = false;
    load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [load]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  // Drop the deleted clinic from the table without a full refetch.
  const handleDeleted = useCallback((deleted: AdminTenant) => {
    setItems((prev) => (prev ? prev.filter((t) => t.id !== deleted.id) : prev));
    setNotice(`Clínica "${deleted.clinic_name}" excluída.`);
    setToDelete(null);
  }, []);

  return (
    <>
      <header className="portal-page-head">
        <div>
          <h1>Clínicas</h1>
          <p className="sub">Todas as clínicas (tenants) da plataforma.</p>
        </div>
      </header>

      <CreateTestTenantPanel
        session={session}
        onCreated={() => {
          load();
        }}
        onAuthError={() => {
          clearSession();
          router.replace("/login");
        }}
      />

      <Notice
        message={notice}
        onDismiss={dismissNotice}
        style={{ marginBottom: 16 }}
      />

      {error ? (
        <div className="portal-error">Não foi possível carregar as clínicas.</div>
      ) : !items ? (
        <div className="portal-loading">
          <div className="portal-spinner" aria-hidden="true" />
          <div>Carregando…</div>
        </div>
      ) : items.length === 0 ? (
        <div className="ptable-wrap">
          <div className="portal-state">Nenhuma clínica cadastrada ainda.</div>
        </div>
      ) : (
        <div className="ptable-wrap">
          <table className="ptable">
            <thead>
              <tr>
                <th>Clínica</th>
                <th>Plano</th>
                <th>Status</th>
                <th>PreCheck</th>
                <th>secretarIA</th>
                <th>Usuários</th>
                <th>Criada em</th>
                <th style={{ textAlign: "right" }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr
                  key={t.id}
                  className="clickable"
                  onClick={() => router.push(`/admin/tenants?id=${t.id}`)}
                >
                  <td className="cell-strong">
                    {t.clinic_name}
                    {paymentMarks(t).map((mark, i) => (
                      <span
                        key={`${mark.label}-${i}`}
                        title={mark.title}
                        aria-label={mark.title}
                        style={{ marginLeft: 6 }}
                      >
                        <StatusBadge tone={i === 0 ? "green" : "blue"} className="pbadge--sm">
                          {mark.label}
                        </StatusBadge>
                      </span>
                    ))}
                  </td>
                  <td className="cell-muted">{t.plan}</td>
                  <td>{statusBadge(t.status)}</td>
                  <td>
                    <ProductMark on={t.precheck_enabled} />
                  </td>
                  <td>
                    <ProductMark on={t.secretaria_enabled} />
                  </td>
                  <td className="cell-muted">{t.users_count}</td>
                  <td className="cell-muted">{formatDate(t.created_at)}</td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      type="button"
                      className="btn--icon-danger"
                      aria-label={`Excluir clínica ${t.clinic_name}`}
                      title="Excluir clínica"
                      onClick={(e) => {
                        // Don't let the click bubble to the row's navigate handler.
                        e.stopPropagation();
                        setNotice(null);
                        setToDelete(t);
                      }}
                    >
                      <BrandIcon name="trash" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DeleteTenantModal
        session={session}
        tenant={toDelete}
        onClose={() => setToDelete(null)}
        onDeleted={handleDeleted}
        onAuthError={() => {
          clearSession();
          router.replace("/login");
        }}
      />
    </>
  );
}

// CreateTestTenantPanel — always-visible inline form for POST /admin/tenants. Owns its
// form state + submit (logic in ./lib/create-tenant, unit-tested there); tells the
// table to refetch on success and offers a link to the new clinic's detail.
function CreateTestTenantPanel({
  session,
  onCreated,
  onAuthError,
}: {
  session: Session;
  onCreated: () => void;
  onAuthError: () => void;
}) {
  const [form, setForm] = useState<CreateTenantForm>(EMPTY_CREATE_TENANT_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formOk, setFormOk] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  // Set after creating with "Clínica de teste" on: opens the env-list popup.
  const [exclusionFor, setExclusionFor] = useState<{ id: string; name: string } | null>(
    null,
  );

  const dismissFormOk = useCallback(() => setFormOk(null), []);

  function set<K extends keyof CreateTenantForm>(key: K, value: CreateTenantForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormOk(null);
    setCreatedId(null);
    setSubmitting(true);
    const result = await submitCreateTenant(form, (payload) =>
      adminCreateTenant(session, payload),
    );
    setSubmitting(false);
    if (!result.ok) {
      if (result.cause && isSessionExpired(result.cause)) {
        onAuthError();
        return;
      }
      setFormError(result.error);
      return;
    }
    const { created } = result;
    setFormOk(`Clínica "${created.clinic_name}" criada.`);
    setCreatedId(created.tenant_id);
    if (form.testClinic && !created.billing_excluded) {
      setExclusionFor({ id: created.tenant_id, name: created.clinic_name });
    }
    setForm(EMPTY_CREATE_TENANT_FORM);
    onCreated();
  }

  const checkLabel = { display: "inline-flex", gap: 8, alignItems: "center", fontSize: 14 };

  return (
    <section className="card" style={{ marginBottom: 24 }}>
      <h2 className="h-card" style={{ marginBottom: 6 }}>
        Criar clínica
      </h2>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 16 }}>
        A clínica nasce ativa com os produtos marcados e sem vínculo com o Stripe. O dono
        entra como gestor com o e-mail e a senha abaixo. Marque &quot;Clínica de teste&quot;
        para receber o código que tira a clínica da cobrança.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 16,
          }}
        >
          <div className="pfield">
            <label htmlFor="ct-clinic">Nome da clínica</label>
            <input
              id="ct-clinic"
              type="text"
              autoComplete="off"
              value={form.clinicName}
              onChange={(e) => set("clinicName", e.target.value)}
              maxLength={255}
              required
            />
          </div>
          <div className="pfield">
            <label htmlFor="ct-email">E-mail do gestor</label>
            <input
              id="ct-email"
              type="email"
              autoComplete="off"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              maxLength={320}
              required
            />
          </div>
          <div className="pfield">
            <label htmlFor="ct-name">Nome do gestor</label>
            <input
              id="ct-name"
              type="text"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={255}
              required
            />
          </div>
          <div className="pfield">
            <label htmlFor="ct-password">Senha</label>
            <input
              id="ct-password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
              maxLength={72}
              required
            />
          </div>
        </div>

        <fieldset style={{ border: 0, padding: 0, margin: "4px 0 16px" }}>
          <legend style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)", marginBottom: 8 }}>
            Produtos
          </legend>
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
            <label style={checkLabel}>
              <input
                type="checkbox"
                checked={form.secretaria}
                onChange={(e) => set("secretaria", e.target.checked)}
              />
              secretarIA
            </label>
            <label style={checkLabel}>
              <input
                type="checkbox"
                checked={form.precheck}
                onChange={(e) => set("precheck", e.target.checked)}
              />
              PreCheck
            </label>
          </div>
        </fieldset>

        <label style={{ ...checkLabel, margin: "0 0 16px" }}>
          <input
            type="checkbox"
            role="switch"
            checked={form.testClinic}
            onChange={(e) => set("testClinic", e.target.checked)}
          />
          Clínica de teste (fora da cobrança)
        </label>

        {formError && (
          <div className="portal-error" style={{ marginBottom: 14 }}>
            {formError}
          </div>
        )}
        <Notice
          message={formOk}
          onDismiss={dismissFormOk}
          autoDismissMs={0}
          style={{ marginBottom: 14 }}
        />

        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="submit" className="btn btn--primary btn--sm" disabled={submitting}>
            {submitting ? "Criando…" : "Criar clínica"}
          </button>
          {createdId && (
            <Link href={`/admin/tenants?id=${createdId}`} className="btn btn--ghost btn--sm">
              Abrir clínica criada →
            </Link>
          )}
        </div>
      </form>
      <BillingExclusionModal
        tenantId={exclusionFor?.id ?? null}
        clinicName={exclusionFor?.name ?? ""}
        alreadyExcluded={false}
        onClose={() => setExclusionFor(null)}
      />
    </section>
  );
}

const EXCLUDED_ENV = "APPOINTMENT_BILLING_EXCLUDED_TENANT_IDS";

// BillingExclusionModal — the "Clínica de teste" popup. The no-billing list is an env
// var the app cannot write, so this only hands the admin the clinic id to paste there.
function BillingExclusionModal({
  tenantId,
  clinicName,
  alreadyExcluded,
  onClose,
}: {
  tenantId: string | null;
  clinicName: string;
  alreadyExcluded: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [tenantId]);

  async function copy() {
    if (!tenantId) return;
    try {
      await navigator.clipboard.writeText(tenantId);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal
      open={tenantId !== null}
      title={alreadyExcluded ? "Clínica de teste" : "Tornar clínica de teste"}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn--primary btn--sm" onClick={onClose}>
          Entendi
        </button>
      }
    >
      <p style={{ fontSize: 14.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>
        {alreadyExcluded ? (
          <>
            <strong style={{ color: "var(--ink)" }}>{clinicName}</strong> já está fora da
            cobrança. Para voltar a cobrar, apague o código abaixo da variável{" "}
            <code>{EXCLUDED_ENV}</code>.
          </>
        ) : (
          <>
            Para <strong style={{ color: "var(--ink)" }}>{clinicName}</strong> não ser
            cobrada, adicione o código abaixo à variável <code>{EXCLUDED_ENV}</code>,
            separado dos outros por vírgula.
          </>
        )}
      </p>
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          margin: "14px 0",
          flexWrap: "wrap",
        }}
      >
        <code
          style={{
            fontSize: 14,
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--paper-2, #f4f4f4)",
            userSelect: "all",
            wordBreak: "break-all",
          }}
        >
          {tenantId}
        </code>
        <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>
          {copied ? "Copiado" : "Copiar código"}
        </button>
      </div>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>
        Faça isso no serviço <strong>brain-api</strong> e também no worker da{" "}
        <strong>secretarIA</strong> (mesma variável, mesmo valor) e reinicie os dois. Até
        lá a clínica é tratada como qualquer outra.
      </p>
    </Modal>
  );
}

// DeleteTenantModal — confirmation dialog for the irreversible cascade delete of one
// clinic. Owns the in-flight/error state; calls back with the deleted tenant so the
// table can drop the row. Rendered once by TenantsTable; `tenant` drives open state.
function DeleteTenantModal({
  session,
  tenant,
  onClose,
  onDeleted,
  onAuthError,
}: {
  session: Session;
  tenant: AdminTenant | null;
  onClose: () => void;
  onDeleted: (t: AdminTenant) => void;
  onAuthError: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the error whenever a different clinic is targeted (or the modal closes).
  useEffect(() => {
    setError(null);
  }, [tenant]);

  async function handleConfirm() {
    if (!tenant) return;
    setDeleting(true);
    setError(null);
    try {
      await adminDeleteTenant(session, tenant.id);
      onDeleted(tenant);
    } catch (e) {
      if (isSessionExpired(e)) {
        onAuthError();
        return;
      }
      setError(describeApiError(e));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      open={tenant !== null}
      title="Excluir clínica"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onClose}
            disabled={deleting}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn--danger btn--sm"
            onClick={handleConfirm}
            disabled={deleting}
          >
            {deleting ? "Excluindo…" : "Excluir clínica"}
            {!deleting && <BrandIcon name="trash" />}
          </button>
        </>
      }
    >
      {error && (
        <div className="portal-error" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}
      <p style={{ fontSize: 14.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>
        Excluir <strong style={{ color: "var(--ink)" }}>{tenant?.clinic_name}</strong>{" "}
        remove a clínica e tudo que ela possui na plataforma — usuários, acessos,
        assinatura e histórico de uso — além do cadastro dela na secretarIA. Conversas e
        anamneses não são apagadas.
      </p>
      <p style={{ fontSize: 13.5, color: "var(--al-red-ink)", marginTop: 10, fontWeight: 600 }}>
        Esta ação é irreversível.
      </p>
    </Modal>
  );
}

// --- Detail (inline entitlement toggles) -----------------------------------

function TenantDetail({
  session,
  tenantId,
}: {
  session: Session;
  tenantId: string;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<AdminTenantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"precheck" | "secretaria" | null>(null);
  const [showExclusion, setShowExclusion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminGetTenant(session, tenantId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (cancelled) return;
        if (isSessionExpired(e)) {
          clearSession();
          router.replace("/login");
          return;
        }
        setError(describeApiError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [session, tenantId, router]);

  // Flip one product flag and persist via PATCH (server is the source of truth).
  const toggleProduct = useCallback(
    async (product: "precheck" | "secretaria") => {
      if (!detail) return;
      const current =
        product === "precheck"
          ? detail.entitlements.precheck_enabled
          : detail.entitlements.secretaria_enabled;
      const next = !current;
      // Build an explicit patch (a computed-key object would not satisfy EntitlementPatch).
      const patch =
        product === "precheck"
          ? { precheck_enabled: next }
          : { secretaria_enabled: next };
      setSaving(product);
      setError(null);
      try {
        const updated = await adminPatchEntitlements(session, tenantId, patch);
        setDetail((d) => (d ? { ...d, entitlements: updated } : d));
      } catch (e) {
        if (isSessionExpired(e)) {
          clearSession();
          router.replace("/login");
          return;
        }
        setError(describeApiError(e));
      } finally {
        setSaving(null);
      }
    },
    [detail, session, tenantId, router],
  );

  if (error && !detail) {
    return (
      <>
        <BackLink />
        <div className="portal-error">{error}</div>
      </>
    );
  }
  if (!detail) {
    return (
      <>
        <BackLink />
        <div className="portal-loading">
          <div className="portal-spinner" aria-hidden="true" />
          <div>Carregando…</div>
        </div>
      </>
    );
  }

  const ent = detail.entitlements;
  return (
    <>
      <BackLink />
      <header className="portal-page-head">
        <div>
          <h1>
            {detail.clinic_name}
          </h1>
          <p className="sub">
            {detail.users_count} usuário(s) · Plano {ent.plan} ·{" "}
            {statusBadge(ent.status)}
          </p>
        </div>
      </header>

      {error && <div className="portal-error" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))" }}>
        <ProductToggle
          label="PreCheck"
          description={
            WHATSAPP_ENABLED
              ? "Anamnese pré-consulta via WhatsApp."
              : "Anamnese pré-consulta com o paciente."
          }
          on={ent.precheck_enabled}
          saving={saving === "precheck"}
          onToggle={() => toggleProduct("precheck")}
        />
        <ProductToggle
          label="secretarIA"
          description={
            WHATSAPP_ENABLED
              ? "Secretária de IA / agenda via WhatsApp."
              : "Secretária de IA / agenda, pelo chat da clínica."
          }
          on={ent.secretaria_enabled}
          saving={saving === "secretaria"}
          onToggle={() => toggleProduct("secretaria")}
        />
        <ProductToggle
          label="Clínica de teste"
          description="Fora de toda cobrança. Mostra o código para a lista de clínicas fora da cobrança."
          on={detail.billing_excluded === true}
          saving={false}
          onToggle={() => setShowExclusion(true)}
        />
      </div>

      <ManualPlanCard
        session={session}
        tenantId={tenantId}
        currentPlan={ent.plan}
        hasSubscription={Boolean(ent.stripe_subscription_id)}
        onUpdated={(updated) => setDetail((d) => (d ? { ...d, entitlements: updated } : d))}
        onAuthError={() => {
          clearSession();
          router.replace("/login");
        }}
      />

      <BillingExclusionModal
        tenantId={showExclusion ? detail.id : null}
        clinicName={detail.clinic_name}
        alreadyExcluded={detail.billing_excluded === true}
        onClose={() => setShowExclusion(false)}
      />

      <ProfessionalCapacityCard
        session={session}
        tenantId={tenantId}
        secretariaEnabled={ent.secretaria_enabled}
        onAuthError={() => {
          clearSession();
          router.replace("/login");
        }}
      />

      <ContactEmailCard
        session={session}
        tenantId={tenantId}
        secretariaEnabled={ent.secretaria_enabled}
        onAuthError={() => {
          clearSession();
          router.replace("/login");
        }}
      />
    </>
  );
}

// ProfessionalCapacityCard — how many professionals the clinic may keep active (the cap
// the secretarIA checks on every invite), over GET/PUT /admin/tenants/{id}/
// professional-capacity. Reloads when the secretarIA is toggled, since that decides
// whether the cap is editable. Validation/copy live in ./lib/professional-capacity.
function ProfessionalCapacityCard({
  session,
  tenantId,
  secretariaEnabled,
  onAuthError,
}: {
  session: Session;
  tenantId: string;
  secretariaEnabled: boolean;
  onAuthError: () => void;
}) {
  const [capacity, setCapacity] = useState<ProfessionalCapacity | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const dismissOk = useCallback(() => setOk(null), []);
  // onAuthError is a fresh closure on every parent render; read it through a ref so it
  // never retriggers the load below.
  const onAuthErrorRef = useRef(onAuthError);
  onAuthErrorRef.current = onAuthError;

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setError(null);
    setOk(null);
    adminGetProfessionalCapacity(session, tenantId)
      .then((c) => {
        if (cancelled) return;
        setCapacity(c);
        setInput(String(c.max_professionals));
      })
      .catch((e) => {
        if (cancelled) return;
        if (isSessionExpired(e)) {
          onAuthErrorRef.current();
          return;
        }
        setLoadError(describeApiError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [session, tenantId, secretariaEnabled]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!capacity) return;
    setError(null);
    setOk(null);
    const parsed = parseCapacityInput(input, capacity);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setSaving(true);
    try {
      const updated = await adminSetProfessionalCapacity(session, tenantId, parsed.value);
      setCapacity(updated);
      setInput(String(updated.max_professionals));
      setOk(
        `Limite salvo: ${updated.max_professionals} ${
          updated.max_professionals === 1 ? "profissional" : "profissionais"
        }.`,
      );
    } catch (err) {
      if (isSessionExpired(err)) {
        onAuthError();
        return;
      }
      setError(describeCapacityError(err));
    } finally {
      setSaving(false);
    }
  }

  const blocked = capacity ? describeBlockedReason(capacity.blocked_reason) : null;
  const unchanged = capacity !== null && input.trim() === String(capacity.max_professionals);

  return (
    <section className="card" style={{ marginTop: 24 }}>
      <h2 className="h-card" style={{ marginBottom: 6 }}>
        Profissionais
      </h2>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 16 }}>
        Quantos médicos ou profissionais a clínica pode manter ativos. Ao chegar no limite,
        novos convites são recusados. Baixar o limite nunca desativa ninguém. Se a clínica
        assinar um plano pelo Stripe, o limite passa a vir do plano.
      </p>

      {loadError ? (
        <div className="portal-error">{loadError}</div>
      ) : !capacity ? (
        <div className="portal-loading">
          <div className="portal-spinner" aria-hidden="true" />
          <div>Carregando…</div>
        </div>
      ) : (
        <>
          <div style={{ fontWeight: 600, fontSize: 15, color: "var(--ink)", marginBottom: 12 }}>
            {describeUsage(capacity)}
          </div>

          {blocked ? (
            <p style={{ fontSize: 13.5, color: "var(--ink-soft)" }}>{blocked}</p>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <div
                style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}
              >
                <div className="pfield" style={{ marginBottom: 0, width: 180 }}>
                  <label htmlFor="cap-max">Limite de profissionais</label>
                  <input
                    id="cap-max"
                    type="number"
                    inputMode="numeric"
                    min={Math.max(1, capacity.active_professionals ?? 1)}
                    max={capacity.max_allowed}
                    step={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    aria-describedby={error ? "cap-error" : undefined}
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn--primary btn--sm"
                  disabled={saving || unchanged}
                >
                  {saving ? "Salvando…" : "Salvar limite"}
                </button>
              </div>
              {error && (
                <div id="cap-error" className="portal-error" role="alert" style={{ marginTop: 14 }}>
                  {error}
                </div>
              )}
              <Notice message={ok} onDismiss={dismissOk} style={{ marginTop: 14 }} />
            </form>
          )}
        </>
      )}
    </section>
  );
}

// ContactEmailCard — the clinic's operational e-mail (where it receives new-booking,
// payment and handoff alerts), over GET/PATCH /admin/tenants/{id}/contact-email. The
// value lives in the secretarIA: a clinic with no record there (PreCheck-only) gets an
// explanation instead of the form. Validation/copy live in ./lib/contact-email.
function ContactEmailCard({
  session,
  tenantId,
  secretariaEnabled,
  onAuthError,
}: {
  session: Session;
  tenantId: string;
  secretariaEnabled: boolean;
  onAuthError: () => void;
}) {
  const [saved, setSaved] = useState<TenantContactEmail | null>(null);
  const [noRecord, setNoRecord] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const dismissOk = useCallback(() => setOk(null), []);
  // onAuthError is a fresh closure on every parent render; read it through a ref so it
  // never retriggers the load below.
  const onAuthErrorRef = useRef(onAuthError);
  onAuthErrorRef.current = onAuthError;

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setNoRecord(false);
    setError(null);
    setOk(null);
    getTenantContactEmail(session, tenantId)
      .then((c) => {
        if (cancelled) return;
        setSaved(c);
        setInput(c.contact_email ?? "");
      })
      .catch((e) => {
        if (cancelled) return;
        if (isSessionExpired(e)) {
          onAuthErrorRef.current();
          return;
        }
        if (isSecretariaRecordMissing(e)) {
          setNoRecord(true);
          return;
        }
        setLoadError(describeContactEmailLoadError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [session, tenantId, secretariaEnabled, reloadKey]);

  async function persist(next: string | null, action: "save" | "remove") {
    setError(null);
    setOk(null);
    setSaving(action);
    try {
      const updated = await patchTenantContactEmail(session, tenantId, next);
      setSaved(updated);
      setInput(updated.contact_email ?? "");
      setOk(describeContactEmailSaved(updated.contact_email));
    } catch (err) {
      if (isSessionExpired(err)) {
        onAuthError();
        return;
      }
      if (isSecretariaRecordMissing(err)) {
        setNoRecord(true);
        return;
      }
      setError(describeContactEmailError(err));
    } finally {
      setSaving(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!saved) return;
    const parsed = parseContactEmailInput(input);
    if (!parsed.ok) {
      setOk(null);
      setError(parsed.error);
      return;
    }
    void persist(parsed.value, "save");
  }

  const busy = saving !== null;
  const changed = saved !== null && contactEmailChanged(input, saved.contact_email);
  const clearing = saved?.contact_email != null && input.trim() === "";

  return (
    <section className="card" style={{ marginTop: 24 }}>
      <h2 className="h-card" style={{ marginBottom: 6 }}>
        E-mail da clínica
      </h2>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 16 }}>
        É neste e-mail que a clínica recebe os avisos: novas consultas marcadas, avisos de
        pagamento e conversas que precisam de atendimento humano.
      </p>

      {loadError ? (
        <>
          <div className="portal-error" role="alert">
            {loadError}
          </div>
          <button
            type="button"
            className="btn btn--outline btn--sm"
            style={{ marginTop: 12 }}
            onClick={() => setReloadKey((k) => k + 1)}
          >
            Tentar de novo
          </button>
        </>
      ) : noRecord ? (
        <div
          className="card-soft"
          role="status"
          style={{ padding: 16, fontSize: 13.5, color: "var(--ink-soft)" }}
        >
          {SECRETARIA_RECORD_MISSING_TEXT} Quando a clínica passar a usar a secretarIA, o e-mail
          poderá ser cadastrado aqui.
        </div>
      ) : !saved ? (
        <div className="portal-loading">
          <div className="portal-spinner" aria-hidden="true" />
          <div>Carregando…</div>
        </div>
      ) : (
        <>
          <div
            style={{
              fontWeight: 600,
              fontSize: 15,
              color: saved.contact_email ? "var(--ink)" : "var(--ink-soft)",
              marginBottom: 14,
              overflowWrap: "anywhere",
            }}
          >
            {describeCurrentContactEmail(saved.contact_email)}
          </div>

          {/* Right under the value it confirms, so it is seen without scrolling. */}
          <Notice message={ok} onDismiss={dismissOk} style={{ marginBottom: 14 }} />

          <form onSubmit={handleSubmit} noValidate>
            <div className="pfield" style={{ marginBottom: 12, maxWidth: 420 }}>
              <label htmlFor="contact-email">E-mail da clínica</label>
              <input
                id="contact-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                maxLength={254}
                placeholder="contato@clinica.com.br"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={
                  [error ? "contact-email-error" : null, clearing ? "contact-email-hint" : null]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
              />
              {clearing && (
                <p
                  id="contact-email-hint"
                  style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 7 }}
                >
                  Com o campo vazio, salvar remove o e-mail da clínica.
                </p>
              )}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="submit"
                className="btn btn--primary btn--sm"
                disabled={busy || !changed}
              >
                {saving === "save" ? "Salvando…" : "Salvar e-mail"}
              </button>
              {saved.contact_email && (
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  disabled={busy}
                  onClick={() => void persist(null, "remove")}
                >
                  {saving === "remove" ? "Removendo…" : "Remover e-mail"}
                </button>
              )}
            </div>
            {error && (
              <div
                id="contact-email-error"
                className="portal-error"
                role="alert"
                style={{ marginTop: 14 }}
              >
                {error}
              </div>
            )}
          </form>
        </>
      )}
    </section>
  );
}

function BackLink() {
  return (
    <Link
      href="/admin/tenants"
      className="btn btn--ghost btn--sm"
      style={{ marginBottom: 14, paddingLeft: 8 }}
    >
      ← Voltar para clínicas
    </Link>
  );
}

// ProductToggle — a labelled inline switch that PATCHes a single entitlement flag.
// The plans the server accepts in PATCH /admin/tenants/{id}/entitlements (catalog order).
const MANUAL_PLANS: { id: string; label: string }[] = [
  { id: "free", label: "Gratuito (sem produto)" },
  { id: "precheck_start", label: "PreCheck Inicial" },
  { id: "precheck_basic", label: "PreCheck Básico" },
  { id: "precheck_advanced", label: "PreCheck Avançado" },
  { id: "secretaria_basico", label: "secretarIA Mensal" },
  { id: "secretaria_anual", label: "secretarIA Anual" },
  { id: "complete_clinic_combo", label: "PreCheck + secretarIA" },
];

// ManualPlanCard — give a clinic a plan by hand, with no Stripe subscription behind it.
// The server re-derives products, add-ons and limits from the plan, so the clinic behaves
// like one that bought it (quota, purchases of pré-consultas), and nothing is charged for
// the plan itself.
function ManualPlanCard({
  session,
  tenantId,
  currentPlan,
  hasSubscription,
  onUpdated,
  onAuthError,
}: {
  session: Session;
  tenantId: string;
  currentPlan: string;
  hasSubscription: boolean;
  onUpdated: (updated: EntitlementAdmin) => void;
  onAuthError: () => void;
}) {
  const [plan, setPlan] = useState(currentPlan);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setPlan(currentPlan);
  }, [currentPlan]);

  async function apply() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      onUpdated(await adminPatchEntitlements(session, tenantId, { plan }));
      setSaved(true);
    } catch (e) {
      if (isSessionExpired(e)) {
        onAuthError();
        return;
      }
      setError(describeApiError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" style={{ marginTop: 20 }}>
      <h2 className="h-card" style={{ marginBottom: 6 }}>
        Plano definido pela Brain
      </h2>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 14 }}>
        Dá o plano à clínica sem assinatura no Stripe. Produtos, recursos e limites voltam ao
        padrão do plano escolhido.
        {hasSubscription &&
          " Esta clínica tem assinatura no Stripe: a próxima mudança da assinatura substitui o que for definido aqui."}
      </p>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label className="pfield" style={{ margin: 0, minWidth: 260 }}>
          <select aria-label="Plano" value={plan} onChange={(e) => setPlan(e.target.value)} disabled={saving}>
            {!MANUAL_PLANS.some((p) => p.id === plan) && <option value={plan}>{plan}</option>}
            {MANUAL_PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn--sm btn--primary"
          onClick={apply}
          disabled={saving || plan === currentPlan}
        >
          {saving ? "Aplicando…" : "Aplicar plano"}
        </button>
        {saved && <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>Plano aplicado.</span>}
      </div>
      {error && (
        <div className="portal-error" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
    </section>
  );
}

function ProductToggle({
  label,
  description,
  on,
  saving,
  onToggle,
}: {
  label: string;
  description: string;
  on: boolean;
  saving: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="stat-card" style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 16, color: "var(--ink)" }}>{label}</div>
        <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 4 }}>{description}</p>
        <div style={{ marginTop: 10 }}>
          <StatusBadge tone={on ? "green" : "muted"}>
            {on ? "Ativo" : "Inativo"}
          </StatusBadge>
        </div>
      </div>
      <button
        type="button"
        className={`btn btn--sm ${on ? "btn--outline" : "btn--primary"}`}
        onClick={onToggle}
        disabled={saving}
        aria-pressed={on}
      >
        {saving ? "Salvando…" : on ? "Desativar" : "Ativar"}
        {!saving && <BrandIcon name={on ? "ban" : "check"} />}
      </button>
    </div>
  );
}
