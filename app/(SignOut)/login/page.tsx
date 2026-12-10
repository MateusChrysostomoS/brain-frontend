"use client";

// Login (/login) — the unified Brain portal login. Authenticates against brain-api
// (POST /auth/token), stores the JWT session, and routes to a safe ?next= path or the role dashboard.
// Visual chrome is the ported PreCheck-design <AuthShell> — the CHROME only:
// the mark it renders is Brain's, because this login serves admins, managers
// and secretarIA-only clinics just as much as PreCheck ones. This file owns
// the form state, validation, and the call into `lib/manage-api.login()`.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { listPersonalMemberships, login, loginPersonalAccount, ManageApiError, selectPersonalClinic } from "@/lib/manage-api";
import { billingClinicHref, firstActiveClinic } from "@/lib/billing-clinics";
import { loginClinicDestination, rememberClinicDestination } from "@/lib/new-clinic";
import { plansDestination } from "@/lib/offer-routing";
import { shouldUseLegacyLogin } from "@/lib/plans-access";
import { forgetResetToken, rememberLoginEmail, takeLoginEmail } from "@/lib/password-reset-memory";
import { withConsoleOrigin } from "@/lib/console-return";
import { postLoginRoute, safeNextPath } from "@/lib/safe-next";

import { AuthShell } from "../_shared/AuthShell";
import { PasswordField } from "../_shared/PasswordField";

// Suspense boundary required by Next.js 15 because <LoginInner> reads
// URL search params (?reset=success after a finished password reset).
export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginInner />
    </Suspense>
  );
}

function LoginInner() {
  const router = useRouter();
  const search = useSearchParams();

  // --- State ---
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Prefill when coming back from /esqueci_senha (read-once memory hand-off,
  // lib/password-reset-memory.ts — never the URL or storage).
  // Also drops a reset token left by an abandoned reset (TASK-056 review F2).
  useEffect(() => {
    forgetResetToken();
    const handed = takeLoginEmail();
    if (handed) setEmail(handed);
  }, []);

  // --- Derived ---
  // Show a success banner when /esqueci_senha redirects here after a reset.
  const justReset = search.get("reset") === "success";
  const success = justReset
    ? "Senha redefinida com sucesso. Faça login com a nova senha."
    : "";
  const creationDestination = loginClinicDestination(search.get("next"));
  // TASK-115: the purchase funnel's "yes, I have an account" lands here with
  // next=/app/planos?…; rebuilt from allow-listed values only (offer-routing).
  const plansNext = plansDestination(search.get("next"));

  // --- Handlers ---
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Preencha e-mail e senha.");
      return;
    }
    setLoading(true);
    try {
      if (creationDestination) {
        rememberClinicDestination(creationDestination);
        await loginPersonalAccount(email.trim(), password);
        router.push(creationDestination);
        return;
      }
      if (plansNext) {
        // Account login first: the legacy login refuses multi-clinic accounts.
        // /app/planos then picks the clinic. Fall back to the legacy login only
        // when the account login cannot serve this account at all.
        try {
          await loginPersonalAccount(email.trim(), password);
        } catch (err) {
          if (!(err instanceof ManageApiError && shouldUseLegacyLogin(err.status, err.message))) throw err;
          await login(email.trim(), password);
        }
        router.push(plansNext);
        return;
      }
      if (search.get("conta") === "pessoal") {
        const asked = search.get("vinculo");
        if (asked && !/^[0-9a-f-]{36}$/i.test(asked)) {
          setError("Volte ao portal e abra o plano da clínica que deseja gerenciar.");
          setLoading(false);
          return;
        }
        await loginPersonalAccount(email.trim(), password);
        // TASK-116: no clinic named (the "mais de uma clínica" link) — open the first
        // active one; the billing screen's selector shows it and switches.
        const userId = asked ?? firstActiveClinic(await listPersonalMemberships());
        if (!userId) {
          setError("Sua conta não tem nenhuma clínica ativa no momento.");
          setLoading(false);
          return;
        }
        await selectPersonalClinic(userId);
        router.push(billingClinicHref(userId));
        return;
      }
      // login() authenticates against brain-api and persists the session.
      const session = await login(email.trim(), password);
      // `?next=` (e.g. the Brain-Message console's "Ver planos" link, which
      // sends `next=/#planos`) wins only when safeNextPath accepts it — a
      // same-origin relative path. Otherwise route by JWT role (RBAC task 3A).
      // Keep `origem=console` on a followed `next` (e.g. `/#planos`), so the plan click
      // after login still returns to the Brain-Message portal. The role-home fallback
      // (no safe next) is left untouched.
      const next = safeNextPath(search.get("next"));
      router.push(
        next
          ? withConsoleOrigin(next, search.get("origem"))
          : postLoginRoute(session.role, null),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg === "Credenciais inválidas"
          ? "E-mail ou senha incorretos."
          : "Erro ao conectar. Tente novamente.",
      );
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={
        <>
          Acesso à <em>sua clínica</em>.
        </>
      }
      subtitle={
        search.get("conta") === "pessoal" && !search.get("vinculo")
          ? "Entre com seu e-mail e senha. Depois você escolhe a clínica na tela de cobrança."
          : "Entre para acessar o portal da sua clínica."
      }
      error={error}
      success={success}
      belowCard={
        <>
          <div className="login-divider">ou</div>
          {plansNext ? (
            <p className="login-help">
              Usa o PreCheck e não consegue entrar? <Link href="/#contato">Não consigo entrar</Link>
            </p>
          ) : (
            <p className="login-help">
              Sua clínica ainda não usa a Brain?{" "}
              <Link href="/#contato">Agendar demonstração</Link>
            </p>
          )}
        </>
      }
    >
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="clinica@email.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <PasswordField
          id="senha"
          label="Senha"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          required
        />

        <div className="login-row">
          <label>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Lembrar de mim
          </label>
          <Link href="/esqueci_senha" onClick={() => { rememberLoginEmail(email); rememberClinicDestination(creationDestination); }}>
            Esqueci a senha
          </Link>
        </div>

        <button
          type="submit"
          className="btn btn-primary login-submit"
          disabled={loading}
        >
          {loading ? (
            "Entrando…"
          ) : (
            <>
              Entrar
              <ArrowRightIcon />
            </>
          )}
        </button>
      </form>
      {/* TASK-116: the plain login refuses an account with two or more clinics. */}
      {!creationDestination && !plansNext && search.get("conta") !== "pessoal" && (
        <p className="login-help">
          Tem mais de uma clínica?{" "}
          <Link href="/login?conta=pessoal">Entre por aqui</Link>
        </p>
      )}
    </AuthShell>
  );
}

function LoginFallback() {
  return (
    <AuthShell
      title={
        <>
          Acesso à <em>sua clínica</em>.
        </>
      }
      subtitle="Carregando…"
    >
      <div style={{ height: 200 }} aria-hidden="true" />
    </AuthShell>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}
