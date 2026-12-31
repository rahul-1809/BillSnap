import * as React from "react";
import { getAvatarPreset, getInitials } from "@/lib/avatars";

export interface AvatarProps {
  name: string;
  avatarId?: string | null;
  size?: number;
  className?: string;
}

export function Avatar({
  name,
  avatarId,
  size = 36,
  className = "",
}: AvatarProps) {
  const preset = getAvatarPreset(avatarId);
  const initials = getInitials(name);

  if (preset?.src) {
    return (
      <img
        src={preset.src}
        alt=""
        width={size}
        height={size}
        aria-hidden="true"
        style={{ width: size, height: size, backgroundColor: preset.bg }}
        className={[
          "shrink-0 rounded-full object-cover object-top select-none",
          className,
        ].join(" ")}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundColor: preset?.bg ?? "var(--color-primary)",
        color: preset?.fg ?? "#FFFFFF",
        fontSize: Math.max(11, Math.round(size * 0.36)),
        border: preset?.border ? `2px solid ${preset.border}` : undefined,
      }}
      className={[
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight select-none",
        className,
      ].join(" ")}
    >
      {initials}
    </span>
  );
}
