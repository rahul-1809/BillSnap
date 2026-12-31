export interface AvatarPreset {
  id: string;
  label: string;
  group: "Male" | "Female" | "Neutral";
  src?: string;
  bg: string;
  fg: string;
  border?: string;
}

/**
 * Modern illustrated corporate profile avatars (stored locally under /public/avatars)
 * plus two clean brand-harmonized monogram options.
 */
export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "male-1",
    label: "Male avatar 1",
    group: "Male",
    src: "/avatars/male-1.jpg",
    bg: "#E6F2F3",
    fg: "#1B1B1B",
  },
  {
    id: "male-2",
    label: "Male avatar 2",
    group: "Male",
    src: "/avatars/male-2.jpg",
    bg: "#F7F1E8",
    fg: "#1B1B1B",
  },
  {
    id: "male-3",
    label: "Male avatar 3",
    group: "Male",
    src: "/avatars/male-3.jpg",
    bg: "#ECECE8",
    fg: "#1B1B1B",
  },
  {
    id: "female-1",
    label: "Female avatar 1",
    group: "Female",
    src: "/avatars/female-1.jpg",
    bg: "#F7F1E8",
    fg: "#1B1B1B",
  },
  {
    id: "female-2",
    label: "Female avatar 2",
    group: "Female",
    src: "/avatars/female-2.jpg",
    bg: "#E6F2F3",
    fg: "#1B1B1B",
  },
  {
    id: "female-3",
    label: "Female avatar 3",
    group: "Female",
    src: "/avatars/female-3.jpg",
    bg: "#ECECE8",
    fg: "#1B1B1B",
  },
  {
    id: "neutral-1",
    label: "Obsidian monogram",
    group: "Neutral",
    bg: "#1B1B1B",
    fg: "#FFFFFF",
  },
  {
    id: "neutral-2",
    label: "Teal monogram",
    group: "Neutral",
    bg: "#09515E",
    fg: "#FFFFFF",
    border: "#AA8453",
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

/**
 * Strips punctuation (so "Rahul (Manager)" -> "RM", never "R(").
 */
export function getInitials(name: string): string {
  const parts = name
    .replace(/[^a-zA-Z0-9\s]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
