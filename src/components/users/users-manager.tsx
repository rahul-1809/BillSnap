"use client";

import * as React from "react";
import {
  UserPlus,
  Copy,
  Check,
  Key,
  Prohibit,
  CheckCircle,
  WarningCircle,
  ShieldCheck,
  User,
  Briefcase,
  CaretDown,
} from "@phosphor-icons/react";
import type { UserRole } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  setupTokenExpiresAt: string | null;
  createdAt: string;
}

interface UsersManagerProps {
  initialUsers: UserRow[];
  currentUserId: string;
}

const ROLE_LABELS: Record<UserRole, string> = {
  DIRECTOR: "Director",
  MANAGER: "Manager",
  ASSISTANT: "Assistant",
};

function RolePill({ role }: { role: UserRole }) {
  const Icon =
    role === "MANAGER"
      ? ShieldCheck
      : role === "DIRECTOR"
        ? Briefcase
        : User;

  const tone =
    role === "MANAGER"
      ? "bg-[var(--color-success-bg)] text-[var(--color-success)] border-[var(--color-success)]/20"
      : role === "DIRECTOR"
        ? "bg-[var(--color-warning-bg)] text-[var(--color-accent-strong)] border-[var(--color-accent)]/35"
        : "bg-[var(--color-surface-muted)] text-[var(--color-text)] border-[var(--color-border-strong)]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${tone}`}
    >
      <Icon size={14} weight="regular" aria-hidden="true" />
      {ROLE_LABELS[role]}
    </span>
  );
}

export function UsersManager({
  initialUsers,
  currentUserId,
}: UsersManagerProps) {
  const [users, setUsers] = React.useState<UserRow[]>(initialUsers);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [nameError, setNameError] = React.useState<string | undefined>();
  const [emailError, setEmailError] = React.useState<string | undefined>();
  const [role, setRole] = React.useState<UserRole>("ASSISTANT");
  const [roleOpen, setRoleOpen] = React.useState(false);
  const roleDropdownRef = React.useRef<HTMLDivElement>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = React.useState<{
    url: string;
    forName: string;
    kind: "invite" | "reset";
  } | null>(null);
  const [copied, setCopied] = React.useState(false);
  const errorRef = React.useRef<HTMLDivElement>(null);

  const hasActiveManager = users.some(
    (u) => u.role === "MANAGER" && u.isActive
  );

  React.useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.focus();
    }
  }, [error]);

  React.useEffect(() => {
    if (!roleOpen) return;
    function onDocClick(e: MouseEvent) {
      if (
        roleDropdownRef.current &&
        !roleDropdownRef.current.contains(e.target as Node)
      ) {
        setRoleOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setRoleOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [roleOpen]);

  const roleOptions: Array<{ value: UserRole; label: string; hint: string }> = [
    {
      value: "ASSISTANT",
      label: "Financial Assistant",
      hint: "Submits bills & reviews Director bills",
    },
    {
      value: "DIRECTOR",
      label: "Director",
      hint: "Submits bills, views dashboard & ledger",
    },
    ...(!hasActiveManager
      ? [
          {
            value: "MANAGER" as UserRole,
            label: "Financial Manager",
            hint: "Full access, approvals & team management",
          },
        ]
      : []),
  ];

  const selectedRoleLabel =
    roleOptions.find((o) => o.value === role)?.label ?? "Financial Assistant";

  async function refreshUsers() {
    const res = await fetch("/api/users", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { users: UserRow[] };
      setUsers(data.users);
    }
  }

  async function handleInvite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNameError(undefined);
    setEmailError(undefined);
    setGeneratedLink(null);
    setCopied(false);

    let hasFieldError = false;
    if (name.trim().length < 2) {
      setNameError("Full name must be at least 2 characters.");
      hasFieldError = true;
    }
    if (!email.trim().includes("@")) {
      setEmailError("Enter a valid email address.");
      hasFieldError = true;
    }
    if (hasFieldError) {
      setError("Please fix the highlighted fields before creating the invite.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), role }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        setupUrl?: string;
        user?: UserRow;
      };

      if (!res.ok) {
        setError(data.error ?? "Failed to invite user.");
        return;
      }

      if (data.setupUrl && data.user) {
        setGeneratedLink({
          url: data.setupUrl,
          forName: data.user.name,
          kind: "invite",
        });
      }

      setName("");
      setEmail("");
      setRole("ASSISTANT");
      await refreshUsers();
    } catch {
      setError("Network error while inviting user.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(user: UserRow) {
    setError(null);
    setBusyUserId(user.id);
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not update user status.");
        return;
      }
      await refreshUsers();
    } catch {
      setError("Network error while updating user.");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleResetToken(user: UserRow) {
    setError(null);
    setGeneratedLink(null);
    setCopied(false);
    setBusyUserId(user.id);
    try {
      const res = await fetch(`/api/users/${user.id}/reset-token`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        setupUrl?: string;
      };
      if (!res.ok || !data.setupUrl) {
        setError(data.error ?? "Could not generate reset link.");
        return;
      }
      setGeneratedLink({
        url: data.setupUrl,
        forName: user.name,
        kind: "reset",
      });
      await refreshUsers();
    } catch {
      setError("Network error while generating reset link.");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleCopyLink() {
    if (!generatedLink) return;
    try {
      await navigator.clipboard.writeText(generatedLink.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Could not copy automatically. Please select and copy the link.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-3xl tracking-tight text-[var(--color-primary)]">
          Team &amp; Access
        </h1>
        <p className="text-sm text-[var(--color-text-muted)]">
          Invite users, manage active access, and share one-time password setup
          links.
        </p>
      </div>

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

      {generatedLink ? (
        <Card className="border-[var(--color-success)]/30 bg-[var(--color-success-bg)]">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[var(--color-success)]">
                  {generatedLink.kind === "invite"
                    ? `Invite link ready for ${generatedLink.forName}`
                    : `Password reset link ready for ${generatedLink.forName}`}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                  Copy and share this one-time link directly (e.g., WhatsApp).
                  It expires in 7 days.
                </p>
              </div>
              <Button
                variant="secondary"
                size="md"
                onClick={handleCopyLink}
                className="shrink-0"
              >
                {copied ? (
                  <>
                    <Check size={16} weight="bold" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy size={16} weight="regular" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </Button>
            </div>
            <input
              type="text"
              readOnly
              value={generatedLink.url}
              aria-label="One-time setup link"
              onFocus={(e) => e.currentTarget.select()}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-text)] font-mono"
            />
          </div>
        </Card>
      ) : null}

      {/* Invite User Form */}
      <Card>
        <form
          onSubmit={handleInvite}
          className="flex flex-col gap-4"
          noValidate
        >
          <div className="flex items-center gap-2">
            <UserPlus
              size={20}
              weight="regular"
              className="text-[var(--color-accent-strong)]"
              aria-hidden="true"
            />
            <h2 className="font-serif text-xl text-[var(--color-primary)]">
              Invite a team member
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Input
              label="Full name"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              placeholder="Asha Nair"
            />

            <Input
              label="Work email"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(undefined);
              }}
              error={emailError}
              placeholder="asha@company.com"
            />

            <div className="flex flex-col gap-1.5" ref={roleDropdownRef}>
              <label
                htmlFor="invite-role-button"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                Role
                <span
                  className="ml-0.5 text-[var(--color-danger)]"
                  aria-hidden="true"
                >
                  *
                </span>
              </label>
              <div className="relative">
                <button
                  id="invite-role-button"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={roleOpen}
                  onClick={() => setRoleOpen((prev) => !prev)}
                  className={[
                    "min-h-[44px] w-full flex items-center justify-between gap-2 rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5 text-base text-[var(--color-text)] transition-colors cursor-pointer",
                    roleOpen
                      ? "border-[var(--color-primary)] ring-2 ring-[var(--color-ring)]/20"
                      : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
                  ].join(" ")}
                >
                  <span className="truncate">{selectedRoleLabel}</span>
                  <CaretDown
                    size={16}
                    aria-hidden="true"
                    className={`shrink-0 text-[var(--color-text-muted)] transition-transform ${
                      roleOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {roleOpen ? (
                  <ul
                    role="listbox"
                    aria-label="Select role"
                    className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 shadow-[0_12px_32px_rgba(27,27,27,0.12)] flex flex-col gap-1"
                  >
                    {roleOptions.map((option) => {
                      const active = option.value === role;
                      return (
                        <li key={option.value} role="option" aria-selected={active}>
                          <button
                            type="button"
                            onClick={() => {
                              setRole(option.value);
                              setRoleOpen(false);
                            }}
                            className={[
                              "w-full min-h-[48px] flex items-center justify-between gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-left transition-colors cursor-pointer",
                              active
                                ? "bg-[var(--color-surface-muted)] text-[var(--color-primary)]"
                                : "text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]/60",
                            ].join(" ")}
                          >
                            <span className="flex flex-col min-w-0">
                              <span className="text-sm font-medium">
                                {option.label}
                              </span>
                              <span className="text-xs text-[var(--color-text-muted)]">
                                {option.hint}
                              </span>
                            </span>
                            {active ? (
                              <Check
                                size={16}
                                weight="bold"
                                className="shrink-0 text-[var(--color-teal)]"
                                aria-hidden="true"
                              />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={submitting}>
              <UserPlus size={18} weight="bold" aria-hidden="true" />
              {submitting ? "Creating invite…" : "Create invite link"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Users List */}
      <Card padded={false} className="overflow-hidden">
        <div className="border-b border-[var(--color-border)] px-5 py-4 sm:px-6 flex items-center justify-between">
          <h2 className="font-serif text-xl text-[var(--color-primary)]">
            Invited users ({users.length})
          </h2>
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                <th className="px-6 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Sign-in</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)] text-sm">
              {users.map((user) => {
                const isSelf = user.id === currentUserId;
                const isBusy = busyUserId === user.id;
                return (
                  <tr
                    key={user.id}
                    className="hover:bg-[var(--color-surface-muted)]/60 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-medium text-[var(--color-text)]">
                        {user.name}
                        {isSelf ? (
                          <span className="ml-2 text-xs text-[var(--color-text-muted)]">
                            (you)
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-[var(--color-text-muted)]">
                        {user.email}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <RolePill role={user.role} />
                    </td>
                    <td className="px-4 py-4 text-xs text-[var(--color-text-muted)]">
                      {user.hasPassword && user.hasGoogle
                        ? "Password + Google"
                        : user.hasPassword
                          ? "Password"
                          : user.hasGoogle
                            ? "Google"
                            : "Pending setup"}
                    </td>
                    <td className="px-4 py-4">
                      {user.isActive ? (
                        <span className="inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--color-success)]/20 bg-[var(--color-success-bg)] px-2.5 py-1 text-xs font-medium text-[var(--color-success)]">
                          <CheckCircle
                            size={13}
                            weight="bold"
                            aria-hidden="true"
                          />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--color-danger)]/20 bg-[var(--color-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--color-danger)]">
                          <Prohibit
                            size={13}
                            weight="bold"
                            aria-hidden="true"
                          />
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        {user.isActive ? (
                          <Button
                            variant="secondary"
                            size="md"
                            disabled={isBusy}
                            onClick={() => handleResetToken(user)}
                          >
                            <Key size={16} aria-hidden="true" />
                            Reset link
                          </Button>
                        ) : null}
                        {!isSelf ? (
                          <Button
                            variant={user.isActive ? "ghost" : "secondary"}
                            size="md"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(user)}
                          >
                            {user.isActive ? "Deactivate" : "Reactivate"}
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile stacked cards */}
        <ul className="md:hidden divide-y divide-[var(--color-border)]">
          {users.map((user) => {
            const isSelf = user.id === currentUserId;
            const isBusy = busyUserId === user.id;
            return (
              <li key={user.id} className="p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--color-text)] truncate">
                      {user.name}
                      {isSelf ? (
                        <span className="ml-1.5 text-xs text-[var(--color-text-muted)]">
                          (you)
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)] truncate">
                      {user.email}
                    </p>
                  </div>
                  <RolePill role={user.role} />
                </div>

                <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                  <span>
                    {user.hasPassword && user.hasGoogle
                      ? "Password + Google"
                      : user.hasPassword
                        ? "Password"
                        : user.hasGoogle
                          ? "Google"
                          : "Pending setup"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      user.isActive
                        ? "text-[var(--color-success)] font-medium"
                        : "text-[var(--color-danger)] font-medium"
                    }
                  >
                    {user.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {user.isActive ? (
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={isBusy}
                      onClick={() => handleResetToken(user)}
                    >
                      <Key size={16} aria-hidden="true" />
                      Reset link
                    </Button>
                  ) : null}
                  {!isSelf ? (
                    <Button
                      variant={user.isActive ? "ghost" : "secondary"}
                      size="md"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(user)}
                    >
                      {user.isActive ? "Deactivate" : "Reactivate"}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
