"use client";

import * as React from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Eye,
  EyeSlash,
  SignIn,
  WarningCircle,
  GoogleLogo,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  NotInvited:
    "This Google account is not on the invited list. Ask your Financial Manager to invite you first.",
  AccessDenied:
    "Access was denied. Only active invited BillSnap accounts can sign in.",
  CredentialsSignin: "Incorrect email or password. Please try again.",
  Configuration:
    "Sign-in service is temporarily unavailable. Please try again in a moment.",
};

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const setupDone = searchParams.get("setup") === "success";
  const passwordChanged = searchParams.get("passwordChanged") === "1";

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    errorParam
      ? OAUTH_ERROR_MESSAGES[errorParam] ?? "Unable to sign in. Please try again."
      : null
  );
  const [emailError, setEmailError] = React.useState<string | undefined>();
  const [passwordError, setPasswordError] = React.useState<string | undefined>();
  const [submitting, setSubmitting] = React.useState(false);
  const [googleSubmitting, setGoogleSubmitting] = React.useState(false);
  const errorRef = React.useRef<HTMLDivElement>(null);

  // Prefetch post-login routes while user types credentials
  React.useEffect(() => {
    router.prefetch("/dashboard");
    router.prefetch("/review");
    router.prefetch("/submit");
  }, [router]);

  React.useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.focus();
    }
  }, [error]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setEmailError(undefined);
    setPasswordError(undefined);

    const trimmedEmail = email.trim().toLowerCase();
    let hasError = false;

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setEmailError("Enter your invited work email address.");
      hasError = true;
    }
    if (!password) {
      setPasswordError("Enter your password.");
      hasError = true;
    }

    if (hasError) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn("credentials", {
        email: trimmedEmail,
        password,
        redirect: false,
      });

      if (!result || result.error) {
        if (result?.error === "Configuration") {
          setError(OAUTH_ERROR_MESSAGES.Configuration);
        } else {
          setError(
            "Incorrect email or password, or your account has not been activated yet."
          );
        }
        setSubmitting(false);
        return;
      }

      // Single direct navigation (avoids double router.push + router.refresh RSC round-trip)
      window.location.assign("/");
    } catch {
      setError("Could not reach the server. Please try again.");
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleSubmitting(true);
    await signIn("google", { callbackUrl: "/" });
  }

  return (
    <div className="flex flex-col gap-5">
      {setupDone ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--color-success)]/25 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
        >
          Your password is set. Sign in below with your email and new password.
        </div>
      ) : null}

      {passwordChanged ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--color-success)]/25 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
        >
          Password updated and previous sessions were signed out. Please sign in again.
        </div>
      ) : null}

      {error ? (
        <div
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/25 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          <WarningCircle
            size={18}
            weight="bold"
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Email address"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={emailError}
          placeholder="you@company.com"
        />

        <Input
          label="Password"
          type={showPassword ? "text" : "password"}
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={passwordError}
          trailingElement={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
            >
              {showPassword ? (
                <EyeSlash size={20} weight="regular" aria-hidden="true" />
              ) : (
                <Eye size={20} weight="regular" aria-hidden="true" />
              )}
            </button>
          }
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting}
          className="mt-1"
        >
          <SignIn size={18} weight="bold" aria-hidden="true" />
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      {googleEnabled ? (
        <>
          <div className="relative flex items-center py-1">
            <div className="grow border-t border-[var(--color-border)]" />
            <span className="mx-3 text-xs uppercase tracking-wider text-[var(--color-text-muted)]">
              or
            </span>
            <div className="grow border-t border-[var(--color-border)]" />
          </div>

          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            disabled={googleSubmitting || submitting}
            onClick={handleGoogleSignIn}
          >
            <GoogleLogo size={18} weight="bold" aria-hidden="true" />
            {googleSubmitting ? "Redirecting to Google…" : "Continue with Google"}
          </Button>
        </>
      ) : null}

      <p className="text-center text-sm text-[var(--color-text-muted)]">
        Invite-only access. Need an invite or password reset? Contact your
        Financial Manager.
      </p>
    </div>
  );
}
