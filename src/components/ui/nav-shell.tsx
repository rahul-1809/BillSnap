"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Camera,
  Receipt,
  ClipboardText,
  Table,
  ChartBar,
  UsersThree,
  DotsThree,
  X,
} from "@phosphor-icons/react";
import type { UserRole } from "@/db/schema";
import { Avatar } from "@/components/ui/avatar";
import { useLiveRefresh } from "@/hooks/use-live-refresh";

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
    avatar?: string | null;
  };
  activeHref?: string;
  children: React.ReactNode;
}

export function NavShell({ user, activeHref, children }: NavShellProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [pendingNav, setPendingNav] = React.useState<{
    href: string;
    from: string;
  } | null>(null);
  const [progressHref, setProgressHref] = React.useState<string | null>(null);

  // Refresh router cache only on app/tab resume or reconnect — never blindly wipe cache while navigating
  useLiveRefresh({ intervalMs: 0, refreshRouter: true });

  // Derive active pending target cleanly (clears automatically once pathname changes)
  const pendingHref =
    pendingNav && pendingNav.from === pathname && pendingNav.href !== pathname
      ? pendingNav.href
      : null;

  // Only show the slim progress bar if navigation takes >150ms (cached switches stay 100% instant & silent)
  React.useEffect(() => {
    if (!pendingHref) {
      return;
    }
    const timer = setTimeout(() => setProgressHref(pendingHref), 150);
    return () => clearTimeout(timer);
  }, [pendingHref]);

  const showProgress = Boolean(pendingHref && progressHref === pendingHref);
  const activePath = pendingHref ?? activeHref ?? pathname;

  function handleNavClick(href: string) {
    if (href !== pathname) {
      setPendingNav({ href, from: pathname });
    }
  }

  const visibleItems = NAV_ITEMS.filter((item) =>
    item.roles.includes(user.role)
  );
  const hasMore = visibleItems.length > 5;
  const mobilePrimaryItems = hasMore ? visibleItems.slice(0, 4) : visibleItems;
  const mobileMoreItems = hasMore ? visibleItems.slice(4) : [];
  const isMoreActive = mobileMoreItems.some(
    (item) => activePath === item.href || activePath.startsWith(`${item.href}/`)
  );
  const mobileColumnCount = hasMore
    ? mobilePrimaryItems.length + 1
    : mobilePrimaryItems.length;

  React.useEffect(() => {
    if (!moreOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMoreOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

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
                src="/brand/billsnap-logo.jpg"
                alt="BillSnap logo"
                width={36}
                height={36}
                className="h-9 w-9 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] object-cover"
                priority
              />
              <span className="font-serif text-xl tracking-tight text-[var(--color-primary)]">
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
                  activePath === item.href ||
                  activePath.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    onClick={() => handleNavClick(item.href)}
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
            <Link
              href="/profile"
              prefetch={true}
              onClick={() => handleNavClick("/profile")}
              aria-label="Open profile"
              className={[
                "inline-flex items-center gap-2.5 min-h-[44px] rounded-[var(--radius-full)] border px-2 py-1 pr-3 transition-colors",
                activePath === "/profile"
                  ? "border-[var(--color-primary)] bg-[var(--color-surface-muted)]"
                  : "border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-muted)]",
              ].join(" ")}
            >
              <Avatar name={user.name} avatarId={user.avatar} size={32} />
              <span className="hidden sm:flex flex-col items-start leading-tight">
                <span className="text-sm font-medium text-[var(--color-text)] max-w-[140px] truncate">
                  {user.name}
                </span>
                <span className="text-[11px] text-[var(--color-text-muted)] capitalize">
                  {user.role.toLowerCase()}
                </span>
              </span>
            </Link>
          </div>
        </div>
        {showProgress ? (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[2.5px] overflow-hidden bg-[var(--color-surface-muted)]"
          >
            <div className="nav-progress-bar h-full w-1/3 bg-gradient-to-r from-[var(--color-teal)] via-[var(--color-accent)] to-[var(--color-teal)]" />
          </div>
        ) : null}
      </header>

      {/* Main content */}
      <main
        className={`flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 pb-24 md:pb-10 transition-opacity duration-150 ${
          showProgress ? "opacity-75" : "opacity-100"
        }`}
      >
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
            gridTemplateColumns: `repeat(${mobileColumnCount}, minmax(0, 1fr))`,
          }}
        >
          {mobilePrimaryItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activePath === item.href || activePath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => handleNavClick(item.href)}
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
          {hasMore ? (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-expanded={moreOpen}
              aria-controls="mobile-more-menu"
              aria-label="More navigation options"
              className={[
                "flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-medium transition-colors cursor-pointer",
                moreOpen || isMoreActive
                  ? "text-[var(--color-primary)]"
                  : "text-[var(--color-text-muted)]",
              ].join(" ")}
            >
              <DotsThree
                size={24}
                weight={moreOpen || isMoreActive ? "bold" : "regular"}
                aria-hidden="true"
              />
              <span className="truncate max-w-full px-1">More</span>
            </button>
          ) : null}
        </div>
      </nav>

      {/* Mobile slide-up More sheet */}
      {hasMore && moreOpen ? (
        <div
          className="md:hidden fixed inset-0 z-40 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="More navigation options"
          id="mobile-more-menu"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-[var(--color-primary)]/40 cursor-pointer"
          />
          <div className="relative z-10 rounded-t-[var(--radius-lg)] border-t border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-subtle)] safe-bottom">
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--color-border)]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--color-text)] truncate">
                  {user.name}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] capitalize">
                  {user.role.toLowerCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-[48px] w-[48px] items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X size={20} weight="regular" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-col gap-1">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activePath === item.href ||
                  activePath.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    onClick={() => {
                      setMoreOpen(false);
                      handleNavClick(item.href);
                    }}
                    className={[
                      "flex items-center gap-3 min-h-[48px] rounded-[var(--radius-md)] px-3 text-base font-medium transition-colors",
                      isActive
                        ? "bg-[var(--color-surface-muted)] text-[var(--color-primary)]"
                        : "text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
                    ].join(" ")}
                  >
                    <Icon
                      size={20}
                      weight={isActive ? "fill" : "regular"}
                      aria-hidden="true"
                    />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
