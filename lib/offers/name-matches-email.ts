/** Checks whether a candidate's name plausibly matches the local part of their email address. */
export function nameMatchesEmail(candidateName: string, email: string): boolean {
  const localPart = email.trim().toLowerCase().split("@")[0] ?? "";
  const cleanedLocal = localPart.replace(/[^a-z0-9]/g, "");
  if (!cleanedLocal) {
    return false;
  }

  const tokens = candidateName
    .trim()
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return false;
  }

  const longTokens = tokens.filter((t) => t.length >= 3);
  if (longTokens.some((token) => cleanedLocal.includes(token))) {
    return true;
  }

  // Check initials (e.g. "Riya Verma" -> "rv" or "rverma" / "vermar")
  if (tokens.length >= 2) {
    const initials = tokens.map((t) => t[0]).join("");
    if (initials.length >= 2 && cleanedLocal.includes(initials)) {
      return true;
    }
    const firstInitialLast = `${tokens[0][0]}${tokens[tokens.length - 1]}`;
    if (cleanedLocal.includes(firstInitialLast)) {
      return true;
    }
  }

  return false;
}
