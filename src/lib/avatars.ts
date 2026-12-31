export interface AvatarPreset {
  id: string;
  label: string;
  group: "Male" | "Female" | "Neutral";
  bg: string;
  skin: string;
  hair: string;
  shirt: string;
  style: "short" | "side" | "glasses" | "bob" | "long" | "bun" | "monogram" | "spark";
}

/**
 * Curated Granford-harmonized preset avatars for user profiles.
 * Zero external CDN dependencies — rendered as crisp inline SVGs.
 */
export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "male-1",
    label: "Executive",
    group: "Male",
    bg: "#E6F2F3",
    skin: "#D9A982",
    hair: "#1B1B1B",
    shirt: "#09515E",
    style: "short",
  },
  {
    id: "male-2",
    label: "Modern",
    group: "Male",
    bg: "#F7F1E8",
    skin: "#C68E63",
    hair: "#2D241E",
    shirt: "#1B1B1B",
    style: "side",
  },
  {
    id: "male-3",
    label: "Analyst",
    group: "Male",
    bg: "#ECECE8",
    skin: "#E5BE9E",
    hair: "#3B2F26",
    shirt: "#50483B",
    style: "glasses",
  },
  {
    id: "female-1",
    label: "Lead",
    group: "Female",
    bg: "#F7F1E8",
    skin: "#E2B592",
    hair: "#1B1B1B",
    shirt: "#8A683C",
    style: "bob",
  },
  {
    id: "female-2",
    label: "Director",
    group: "Female",
    bg: "#E6F2F3",
    skin: "#C99269",
    hair: "#2A1F18",
    shirt: "#09515E",
    style: "long",
  },
  {
    id: "female-3",
    label: "Classic",
    group: "Female",
    bg: "#ECECE8",
    skin: "#EAC6A8",
    hair: "#4A3728",
    shirt: "#1B1B1B",
    style: "bun",
  },
  {
    id: "neutral-1",
    label: "Initials",
    group: "Neutral",
    bg: "#1B1B1B",
    skin: "#FFFFFF",
    hair: "#AA8453",
    shirt: "#09515E",
    style: "monogram",
  },
  {
    id: "neutral-2",
    label: "Teal Badge",
    group: "Neutral",
    bg: "#09515E",
    skin: "#FFFFFF",
    hair: "#AA8453",
    shirt: "#148587",
    style: "spark",
  },
];

const AVATAR_ID_SET = new Set(AVATAR_PRESETS.map((a) => a.id));

export function isValidAvatarId(id: string | null | undefined): boolean {
  if (!id) return false;
  return AVATAR_ID_SET.has(id);
}

export function getAvatarPreset(
  id: string | null | undefined
): AvatarPreset | null {
  if (!id) return null;
  return AVATAR_PRESETS.find((a) => a.id === id) ?? null;
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
