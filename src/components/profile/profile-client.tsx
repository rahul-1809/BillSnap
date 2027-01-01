"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  Check,
  CheckCircle,
  Lock,
  SignOut,
  User as UserIcon,
  Warning,
} from "@phosphor-icons/react";
import type { UserRole } from "@/db/schema";
import { AVATAR_PRESETS } from "@/lib/avatars";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface ProfileData {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  DIRECTOR: "Director",
  MANAGER: "Financial Manager",
  ASSISTANT: "Financial Assistant",
};

export function ProfileClient({ initialProfile }: { initialProfile: ProfileData }) {
  const router = useRouter();

  const [name, setName] = React.useState(initialProfile.name);
  const [avatar, setAvatar] = React.useState<string | null>(
    initialProfile.avatar
  );
  const [savingProfile, setSavingProfile] = React.useState(false);
  const [profileMessage, setProfileMessage] = React.useState<string | null>(null);
  const [profileError, setProfileError] = React.useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [savingPassword, setSavingPassword] = React.useState(false);
  const [passwordMessage, setPasswordMessage] = React.useState<string | null>(
    null
  );
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [signingOut, setSigningOut] = React.useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut({ redirect: false });
    } finally {
      window.location.replace("/login");
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setProfileError("Name must be at least 2 characters.");
      return;
    }

    setSavingProfile(true);
    setProfileError(null);
    setProfileMessage(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, avatar }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileError(data.error ?? "Could not update profile.");
        return;
      }
      setProfileMessage("Profile updated.");
      router.refresh();
    } catch {
      setProfileError("Network error while updating profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    setSavingPassword(true);
    setPasswordError(null);
    setPasswordMessage(null);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: initialProfile.hasPassword
            ? currentPassword
            : undefined,
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordError(data.error ?? "Could not update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (data.requireReauth) {
        setPasswordMessage("Password updated. Redirecting to sign in...");
        await signOut({ redirect: false });
        window.location.replace("/login?passwordChanged=1");
        return;
      }
      setPasswordMessage("Password updated successfully.");
    } catch {
      setPasswordError("Network error while updating password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl flex flex-col gap-5 sm:gap-6">
      <header className="flex items-center gap-4">
        <Avatar name={name || initialProfile.name} avatarId={avatar} size={64} />
        <div className="min-w-0">
          <h1 className="font-serif text-3xl tracking-tight text-[var(--color-primary)] truncate">
            {name || initialProfile.name}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)] truncate">
            {ROLE_LABELS[initialProfile.role]} · {initialProfile.email}
          </p>
        </div>
      </header>

      {/* Profile Details & Avatar Picker */}
      <Card className="p-5 sm:p-6">
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-5">
          <div className="flex items-center gap-2">
            <UserIcon size={18} className="text-[var(--color-accent)]" aria-hidden="true" />
            <h2 className="font-serif text-xl text-[var(--color-primary)]">
              Profile details
            </h2>
          </div>

          <Input
            label="Display name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <div className="flex flex-col gap-2.5">
            <span className="text-sm font-medium text-[var(--color-text)]">
              Choose an avatar
            </span>
            <div className="grid grid-cols-4 gap-3">
              {AVATAR_PRESETS.map((preset) => {
                const selected = avatar === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAvatar(preset.id)}
                    aria-pressed={selected}
                    aria-label={preset.label}
                    className={[
                      "relative flex items-center justify-center rounded-[var(--radius-lg)] border p-2.5 transition-all cursor-pointer min-h-[68px]",
                      selected
                        ? "border-[var(--color-primary)] bg-[var(--color-surface-muted)] ring-2 ring-[var(--color-primary)]/15"
                        : "border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-muted)]/60",
                    ].join(" ")}
                  >
                    <Avatar
                      name={name || initialProfile.name}
                      avatarId={preset.id}
                      size={52}
                    />
                    {selected ? (
                      <span className="absolute top-1.5 right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--color-primary)] text-white">
                        <Check size={10} weight="bold" aria-hidden="true" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {profileError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--color-danger)]"
            >
              <Warning size={16} aria-hidden="true" />
              <span>{profileError}</span>
            </div>
          ) : null}

          {profileMessage ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-success)]/30 bg-[var(--color-success-bg)] px-3.5 py-2.5 text-sm text-[var(--color-success)]"
            >
              <CheckCircle size={16} weight="fill" aria-hidden="true" />
              <span>{profileMessage}</span>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Change Password */}
      <Card className="p-5 sm:p-6">
        <form onSubmit={handleChangePassword} className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Lock size={18} className="text-[var(--color-accent)]" aria-hidden="true" />
            <h2 className="font-serif text-xl text-[var(--color-primary)]">
              {initialProfile.hasPassword ? "Change password" : "Set a password"}
            </h2>
          </div>

          {initialProfile.hasPassword ? (
            <Input
              label="Current password"
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          ) : (
            <p className="text-sm text-[var(--color-text-muted)]">
              You currently sign in with Google. Add a password if you also want
              to sign in with email.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="New password"
              type="password"
              name="newPassword"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
            />
            <Input
              label="Confirm new password"
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>

          {passwordError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--color-danger)]"
            >
              <Warning size={16} aria-hidden="true" />
              <span>{passwordError}</span>
            </div>
          ) : null}

          {passwordMessage ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-success)]/30 bg-[var(--color-success-bg)] px-3.5 py-2.5 text-sm text-[var(--color-success)]"
            >
              <CheckCircle size={16} weight="fill" aria-hidden="true" />
              <span>{passwordMessage}</span>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" variant="secondary" disabled={savingPassword}>
              {savingPassword ? "Updating…" : "Update password"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Single Sign Out Location */}
      <Card className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-serif text-lg text-[var(--color-primary)]">
            Sign out
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            End your session on this device.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={signingOut}
          onClick={() => void handleSignOut()}
          className="border-[var(--color-danger)]/50 text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)] hover:border-[var(--color-danger)]"
        >
          <SignOut size={18} aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
      </Card>
    </div>
  );
}
