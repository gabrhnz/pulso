"use client";

const STORAGE_KEY = "pulso.profile.v1";

export type Profile = {
  displayName: string;
  x: string;
  instagram: string;
  tiktok: string;
};

const HANDLE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._]{1,30}$/;

const SOCIALS = [
  ["x", "X"],
  ["instagram", "Instagram"],
  ["tiktok", "TikTok"],
] as const;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Pasted profile URLs collapse to the last path segment. A bare handle is left as-is. */
export function cleanHandle(value: string): string {
  let handle = value.trim();
  if (!handle) return "";
  handle = handle.replace(/^https?:\/\//i, "");
  handle = handle.replace(/^www\./i, "");
  const hosted = handle.match(/^(?:x\.com|twitter\.com|instagram\.com|tiktok\.com)(?:\/(.*))?$/i);
  if (hosted) handle = hosted[1] ?? "";
  handle = (handle.split(/[?#]/)[0] ?? "").trim();
  handle = handle.split("/").filter(Boolean).at(-1) ?? "";
  return handle.replace(/^@+/, "").trim();
}

export function nameIssue(value: string): string | null {
  const displayName = value.trim();
  if (/[\u0000-\u001F]/.test(displayName)) return "El nombre no puede llevar saltos de línea.";
  const length = Array.from(displayName).length;
  if (length < 2 || length > 24) return "El nombre necesita entre 2 y 24 caracteres.";
  return null;
}

export function socialIssue(input: Partial<Pick<Profile, "x" | "instagram" | "tiktok">>): string | null {
  for (const [key, label] of SOCIALS) {
    const handle = cleanHandle(text(input[key]));
    if (!handle) return `Falta el usuario de ${label}.`;
    if (!HANDLE.test(handle)) return `${label} tiene que ser el usuario, sin enlace ni espacios.`;
  }
  return null;
}

export function normalizeProfile(input: Partial<Profile>): Profile | null {
  if (nameIssue(text(input.displayName)) || socialIssue(input)) return null;
  return {
    displayName: text(input.displayName).trim(),
    x: cleanHandle(text(input.x)),
    instagram: cleanHandle(text(input.instagram)),
    tiktok: cleanHandle(text(input.tiktok)),
  };
}

export function readProfile(): Profile | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Profile> | null;
    if (!parsed || typeof parsed !== "object") return null;
    return normalizeProfile({
      displayName: text(parsed.displayName),
      x: text(parsed.x),
      instagram: text(parsed.instagram),
      tiktok: text(parsed.tiktok),
    });
  } catch {
    return null;
  }
}

export function saveProfile(input: Partial<Profile>): Profile | null {
  const profile = normalizeProfile(input);
  if (!profile || typeof window === "undefined") return null;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  return profile;
}
