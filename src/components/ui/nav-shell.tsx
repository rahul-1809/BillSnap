"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  Camera,
  Receipt,
  ClipboardText,
  Table,
  ChartBar,
  DownloadSimple,
  UsersThree,
  SignOut,
} from "@phosphor-icons/react";
import type { UserRole } from "@/db/schema";

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: ChartBar,
    roles: ["DIRECTOR", "MANAGER"],
  },
  {
    href: "/submit",
    label: "Add Bill",
    icon: Camera,
    roles: ["DIRECTOR", "MANAGER", "ASSISTANT"],
  },
  {
    href: "/bills",
    label: "My Bills",
    icon: Receipt,
    roles: ["DIRECTOR", "MANAGER", "ASSISTANT"],
  },
  {
    href: "/review",
    label: "Review",
    icon: ClipboardText,
    roles: ["MANAGER", "ASSISTANT"],
  },
  {
    href: "/ledger",
    label: "Ledger",
    icon: Table,
    roles: ["DIRECTOR", "MANAGER"],
  },
  {
    href: "/exports",
    label: "Exports",
    icon: DownloadSimple,
    roles: ["DIRECTOR", "MANAGER"],
  },
  {
    href: "/users",
    label: "Users",
    icon: UsersThree,
    roles: ["MANAGER"],
  },
];

export interface NavShellProps {
  user: {
    name: string;
    email: string;
    role: UserRole;
  };
  children: React.ReactNode;
}

export function NavShell({ user, children }: NavShellProps) {
  const pathname = usePathname();
  const visibleItems = NAV_ITEMS.filter((item) =>
    item.roles.includes(user.role)
  );
  const mobileItems = visibleItems.slice(0, 5);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-background)] text-[var(--color-text)]">
      {/* Top header */}
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-surface)] safe-top">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href={user.role === "ASSISTANT" ? "/review" : "/dashboard"}
              className="flex items-center gap-3 shrink-0 min-h-[44px]"
              aria-label="BillSnap Home"
            >
              <Image
                src="/brand/granford-logo.svg"
                alt="Granford Hospitality"
                width={120}
                height={34}
                className="h-8 w-auto object-contain"
                priority
              />
              <span className="hidden sm:inline-block h-5 w-px bg-[var(--color-border-strong)]" />
              <span className="font-serif text-lg tracking-tight text-[var(--color-primary)]">
                BillSnap
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1"
            >
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={[
                      "relative inline-flex items-center gap-2 min-h-[44px] px-3 py-2 text-sm font-medium rounded-[var(--radius-md)] transition-colors duration-150 whitespace-nowrap",
                      isActive
                        ? "text-[var(--color-primary)] bg-[var(--color-surface-muted)]"
                        : "text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
                    ].join(" ")}
                  >
                    <Icon
                      size={18}
                      weight={isActive ? "fill" : "regular"}
                      aria-hidden="true"
                    />
                    {item.label}
                    {isActive ? (
                      <span
                        className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[var(--color-accent)]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex flex-col items-end leading-tight">
              <span className="text-sm font-medium text-[var(--color-text)]">
                {user.name}
              </span>
              <span className="text-xs text-[var(--color-text-muted)] capitalize">
                {user.role.toLowerCase()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/login" })}
              aria-label="Sign out"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-muted)] transition-colors cursor-pointer"
            >
              <SignOut size={18} weight="regular" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 pb-24 md:pb-10">
        {children}
      </main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-subtle)] safe-bottom"
      >
        <div
          className="grid h-16"
          style={{
            gridTemplateColumns: `repeat(${mobileItems.length}, minmax(0, 1fr))`,
          }}
        >
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={[
                  "flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-medium transition-colors",
                  isActive
                    ? "text-[var(--color-primary)]"
                    : "text-[var(--color-text-muted)]",
                ].join(" ")}
              >
                <Icon
                  size={22}
                  weight={isActive ? "fill" : "regular"}
                  aria-hidden="true"
                />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
