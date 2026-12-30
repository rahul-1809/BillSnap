import * as React from "react";
import {
  Clock,
  CheckCircle,
  ArrowCounterClockwise,
  XCircle,
  Trash,
  ShieldCheck,
  User,
  Briefcase,
} from "@phosphor-icons/react/dist/ssr";
import type { ExpenseStatus, UserRole } from "@/db/schema";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent";

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const toneClasses: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--color-surface-muted)] text-[var(--color-text)] border-[var(--color-border-strong)]",
  success:
    "bg-[var(--color-success-bg)] text-[var(--color-success)] border-[var(--color-success)]/20",
  warning:
    "bg-[var(--color-warning-bg)] text-[var(--color-warning)] border-[var(--color-warning)]/25",
  danger:
    "bg-[var(--color-danger-bg)] text-[var(--color-danger)] border-[var(--color-danger)]/20",
  accent:
    "bg-[var(--color-warning-bg)] text-[var(--color-accent-strong)] border-[var(--color-accent)]/35",
};

export function Badge({
  tone = "neutral",
  icon,
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        toneClasses[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {icon ? (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}

const STATUS_META: Record<
  ExpenseStatus,
  { label: string; tone: BadgeTone; Icon: React.ElementType }
> = {
  PENDING: { label: "Pending", tone: "warning", Icon: Clock },
  APPROVED: { label: "Approved", tone: "success", Icon: CheckCircle },
  SENT_BACK: {
    label: "Sent back",
    tone: "warning",
    Icon: ArrowCounterClockwise,
  },
  REJECTED: { label: "Rejected", tone: "danger", Icon: XCircle },
  DELETED: { label: "Deleted", tone: "danger", Icon: Trash },
};

export function StatusBadge({ status }: { status: ExpenseStatus }) {
  const { label, tone, Icon } = STATUS_META[status];
  return (
    <Badge tone={tone} icon={<Icon size={14} weight="bold" />}>
      {label}
    </Badge>
  );
}

const ROLE_META: Record<
  UserRole,
  { label: string; tone: BadgeTone; Icon: React.ElementType }
> = {
  DIRECTOR: { label: "Director", tone: "accent", Icon: Briefcase },
  MANAGER: { label: "Manager", tone: "success", Icon: ShieldCheck },
  ASSISTANT: { label: "Assistant", tone: "neutral", Icon: User },
};

export function RoleBadge({ role }: { role: UserRole }) {
  const { label, tone, Icon } = ROLE_META[role];
  return (
    <Badge tone={tone} icon={<Icon size={14} weight="regular" />}>
      {label}
    </Badge>
  );
}
