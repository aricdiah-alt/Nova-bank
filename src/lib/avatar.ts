/**
 * Shared profile avatar helpers: the initials placeholder colours a
 * customer can pick in Profile settings, and how initials are derived.
 * Used by Profile settings, the app header, the drawer and the dashboard
 * so the placeholder looks the same everywhere until a picture is uploaded.
 */

export interface AvatarColour {
  id: string;
  label: string;
  className: string;
}

export const AVATAR_COLOURS: AvatarColour[] = [
  {
    id: "violet-teal",
    label: "Violet to teal",
    className: "bg-gradient-to-br from-violet-600 to-teal-500",
  },
  {
    id: "navy-gold",
    label: "Navy to gold",
    className: "bg-gradient-to-br from-slate-900 to-amber-500",
  },
  {
    id: "violet-pink",
    label: "Violet to pink",
    className: "bg-gradient-to-br from-violet-600 to-pink-500",
  },
  {
    id: "teal-emerald",
    label: "Teal to emerald",
    className: "bg-gradient-to-br from-teal-600 to-emerald-400",
  },
  {
    id: "indigo-sky",
    label: "Indigo to sky",
    className: "bg-gradient-to-br from-indigo-600 to-sky-400",
  },
  {
    id: "amber-rose",
    label: "Amber to rose",
    className: "bg-gradient-to-br from-amber-500 to-rose-500",
  },
];

export const DEFAULT_AVATAR_COLOUR = AVATAR_COLOURS[0].id;

export function avatarColourById(id: string | null | undefined): AvatarColour {
  return AVATAR_COLOURS.find((colour) => colour.id === id) ?? AVATAR_COLOURS[0];
}

export function isAvatarColourId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    AVATAR_COLOURS.some((colour) => colour.id === value)
  );
}

export function initialsFor(
  name: string | null | undefined,
  email: string | null | undefined,
): string {
  const source = (name ?? "").trim() || email || "";
  const initials = source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return initials || "N";
}
