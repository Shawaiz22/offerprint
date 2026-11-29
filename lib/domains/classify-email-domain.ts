import disposableDomains from "disposable-email-domains";
import freeDomains from "free-email-domains";
import { getDomain } from "tldts";

const freeDomainSet = new Set<string>(freeDomains.map((d) => d.toLowerCase()));
const disposableDomainSet = new Set<string>(disposableDomains.map((d) => d.toLowerCase()));

const TYPO_DOMAIN_SUGGESTIONS: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmai.com": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "hotmal.com": "hotmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outllok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "icoud.com": "icloud.com",
  "icloud.co": "icloud.com",
  "protonmal.com": "protonmail.com",
  "redifmail.com": "rediffmail.com",
  "rediffmal.com": "rediffmail.com",
};

export type EmailDomainClassification =
  | { kind: "invalid"; registrableDomain: null }
  | { kind: "disposable"; registrableDomain: string }
  | { kind: "typo"; registrableDomain: string; suggestion: string }
  | { kind: "free"; registrableDomain: string }
  | { kind: "work"; registrableDomain: string };

/** Extracts the registrable domain (eTLD+1) from an email address, domain, or URL. */
export function extractRegistrableDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }
  const hostPart = trimmed.includes("@") ? trimmed.split("@").pop() ?? "" : trimmed;
  if (!hostPart || hostPart.includes(" ")) {
    return null;
  }
  const domain = getDomain(hostPart, { allowPrivateDomains: false });
  return domain ? domain.toLowerCase() : null;
}

/** Classifies an email address's domain as disposable, typo, free, work, or invalid. */
export function classifyEmailDomain(emailOrDomain: string): EmailDomainClassification {
  const registrableDomain = extractRegistrableDomain(emailOrDomain);
  if (!registrableDomain) {
    return { kind: "invalid", registrableDomain: null };
  }

  if (disposableDomainSet.has(registrableDomain)) {
    return { kind: "disposable", registrableDomain };
  }

  const suggestion = TYPO_DOMAIN_SUGGESTIONS[registrableDomain];
  if (suggestion) {
    return { kind: "typo", registrableDomain, suggestion };
  }

  if (freeDomainSet.has(registrableDomain)) {
    return { kind: "free", registrableDomain };
  }

  return { kind: "work", registrableDomain };
}

/** Returns true if the domain looks like an educational institution domain. */
export function isCollegeDomain(domain: string): boolean {
  const normalized = domain.trim().toLowerCase();
  return (
    normalized.endsWith(".ac.in") ||
    normalized.endsWith(".edu.in") ||
    normalized.endsWith(".edu") ||
    normalized.endsWith(".ernet.in") ||
    normalized.endsWith(".res.in")
  );
}
