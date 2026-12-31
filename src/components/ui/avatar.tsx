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

  if (!preset || preset.style === "monogram") {
    return (
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          backgroundColor: preset?.bg ?? "var(--color-primary)",
          color: preset?.skin ?? "#FFFFFF",
          fontSize: Math.max(11, Math.round(size * 0.36)),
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

  if (preset.style === "spark") {
    return (
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          backgroundColor: preset.bg,
          color: preset.skin,
          fontSize: Math.max(11, Math.round(size * 0.36)),
          border: `2px solid ${preset.hair}`,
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

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={["shrink-0 rounded-full overflow-hidden", className].join(" ")}
    >
      <circle cx="32" cy="32" r="32" fill={preset.bg} />

      {/* Back hair for long / bob styles */}
      {preset.style === "long" ? (
        <path
          d="M18 28c0-9 6-16 14-16s14 7 14 16v18c-3 2-6 3-14 3s-11-1-14-3V28z"
          fill={preset.hair}
        />
      ) : null}
      {preset.style === "bob" ? (
        <path
          d="M19 29c0-9 5.5-15 13-15s13 6 13 15v9c-2.5 1-5 1.5-13 1.5s-10.5-.5-13-1.5v-9z"
          fill={preset.hair}
        />
      ) : null}
      {preset.style === "bun" ? (
        <circle cx="32" cy="13" r="6" fill={preset.hair} />
      ) : null}

      {/* Shoulders / attire */}
      <path
        d="M14 60c2-11 9-16 18-16s16 5 18 16H14z"
        fill={preset.shirt}
      />

      {/* Neck */}
      <rect x="27" y="38" width="10" height="8" rx="4" fill={preset.skin} />

      {/* Face */}
      <ellipse cx="32" cy="29" rx="11" ry="12.5" fill={preset.skin} />

      {/* Front hair */}
      {preset.style === "short" ? (
        <path
          d="M21 27c0-7.5 4.8-12 11-12s11 4.5 11 12c-2.5-3.5-6.5-5-11-5s-8.5 1.5-11 5z"
          fill={preset.hair}
        />
      ) : null}
      {preset.style === "side" ? (
        <path
          d="M21 28c0-8 5-13 11.5-13 5.5 0 9.8 3.5 10.5 9.5-3.2-2.2-7.5-3.2-13.5-2.5-3.5.4-6.5 2.4-8.5 6z"
          fill={preset.hair}
        />
      ) : null}
      {preset.style === "glasses" ? (
        <>
          <path
            d="M21 27c0-7.5 4.8-12 11-12s11 4.5 11 12c-2.8-3.8-6.5-4.8-11-4.8S23.8 23.2 21 27z"
            fill={preset.hair}
          />
          <rect
            x="23.5"
            y="26.5"
            width="7"
            height="4.8"
            rx="1.6"
            stroke="#1B1B1B"
            strokeWidth="1.5"
            fill="none"
          />
          <rect
            x="33.5"
            y="26.5"
            width="7"
            height="4.8"
            rx="1.6"
            stroke="#1B1B1B"
            strokeWidth="1.5"
            fill="none"
          />
          <path d="M30.5 28.8h3" stroke="#1B1B1B" strokeWidth="1.4" />
        </>
      ) : null}
      {(preset.style === "bob" ||
        preset.style === "long" ||
        preset.style === "bun") ? (
        <path
          d="M21 26c1.5-7 5.5-10.5 11-10.5S41.5 19 43 26c-3-3.5-6.5-5-11-5s-8 1.5-11 5z"
          fill={preset.hair}
        />
      ) : null}

      {/* Minimal eyes & warm smile */}
      <circle cx="27.5" cy="29" r="1.2" fill="#1B1B1B" />
      <circle cx="36.5" cy="29" r="1.2" fill="#1B1B1B" />
      <path
        d="M28.5 34.2c1.2 1.2 2.4 1.7 3.5 1.7s2.3-.5 3.5-1.7"
        stroke="#1B1B1B"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}
