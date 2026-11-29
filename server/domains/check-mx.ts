import "server-only";
import { resolveMx, resolveTxt } from "node:dns/promises";

const DNS_TIMEOUT_MS = 4_000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("DNS lookup timeout")), ms),
    ),
  ]);
}

/** Checks whether a domain has at least one MX record. */
export async function checkMx(domain: string): Promise<boolean> {
  const cleaned = domain.trim().toLowerCase();
  if (!cleaned) {
    return false;
  }
  try {
    const records = await withTimeout(resolveMx(cleaned), DNS_TIMEOUT_MS);
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  }
}

/** Checks `_offerprint.<domain>` TXT records for `offerprint-verify=<token>`. */
export async function checkOfferprintDnsTxt(
  domain: string,
  expectedToken: string,
): Promise<boolean> {
  const cleaned = domain.trim().toLowerCase();
  if (!cleaned || !expectedToken) {
    return false;
  }
  const targetRecord = `offerprint-verify=${expectedToken}`;
  try {
    const records = await withTimeout(
      resolveTxt(`_offerprint.${cleaned}`),
      DNS_TIMEOUT_MS,
    );
    return records.some((chunks) => chunks.join("").trim() === targetRecord);
  } catch {
    return false;
  }
}
