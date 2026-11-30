"use server";

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CLAIM_EXPIRY_DAYS } from "@/lib/constants";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { firstIssueFailure } from "@/lib/validation/first-issue-error";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { membership, organization, orgClaim } from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { checkOfferprintDnsTxt } from "@/server/domains/check-mx";

const claimProofSchema = z
  .object({
    claimId: z.string().uuid(),
    mode: z.enum(["dns", "letter"]),
    legalName: z.string().trim().min(2, "Enter the legal name.").max(200),
    registrationKind: z.enum(["cin", "llpin", "gstin"]),
    registrationId: z.string().trim().min(5, "Enter the registration ID.").max(40),
    address: z.string().trim().min(5, "Enter the registered address.").max(400),
    website: z.string().trim().url("Enter a valid website URL (https://...).").max(200),
  })
  .strict();

type ClaimProofResult = ActionResult<{ message: string; dnsVerified?: boolean }>;
type ClaimRow = typeof orgClaim.$inferSelect;
type Failure = Extract<ActionResult<never>, { ok: false }>;
type Proof = { ok: true; dnsOk: boolean; authDocId: string | null } | Failure;

async function collectProof(input: {
  mode: "dns" | "letter";
  claim: ClaimRow;
  formData: FormData;
  userId: string;
}): Promise<Proof> {
  const { mode, claim, formData, userId } = input;
  if (mode === "dns") {
    const dnsOk = await checkOfferprintDnsTxt(claim.domain, claim.dnsToken);
    if (!dnsOk) {
      return {
        ok: false,
        error: {
          code: "DNS_NOT_FOUND",
          message: `TXT record offerprint-verify=${claim.dnsToken} was not found at _offerprint.${claim.domain}.`,
        },
      };
    }
    return { ok: true, dnsOk, authDocId: claim.authorizationDocumentId };
  }

  const file = formData.get("authorizationFile");
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false,
      error: {
        code: "MISSING_FILE",
        message: "Upload a signed authorization letter (PDF, PNG, or JPEG).",
        field: "authorizationFile",
      },
    };
  }
  const stored = await storeEncryptedDocument({
    file,
    kind: "authorization",
    ownerUserId: userId,
    orgId: claim.orgId,
  });
  if (!stored.ok) {
    return {
      ok: false,
      error: { code: "INVALID_FILE", message: stored.message, field: "authorizationFile" },
    };
  }
  return { ok: true, dnsOk: false, authDocId: stored.documentId };
}

async function loadOwnOpenClaim(claimId: string, userId: string): Promise<ActionResult<ClaimRow>> {
  const [claim] = await getDb()
    .select()
    .from(orgClaim)
    .where(and(eq(orgClaim.id, claimId), eq(orgClaim.claimantUserId, userId)))
    .limit(1);
  if (!claim) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Claim not found." } };
  }
  if (claim.status === "approved" || claim.status === "rejected" || claim.status === "expired") {
    return { ok: false, error: { code: "CLAIM_CLOSED", message: "This claim is already closed." } };
  }
  return { ok: true, data: claim };
}

/** Submits DNS TXT or authorization letter proof for an organization claim. */
export async function submitClaimProofAction(
  _prev: ClaimProofResult | null,
  formData: FormData,
): Promise<ClaimProofResult> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in to continue." } };
  }

  const parsed = claimProofSchema.safeParse({
    claimId: formData.get("claimId"),
    mode: formData.get("mode"),
    legalName: formData.get("legalName"),
    registrationKind: formData.get("registrationKind"),
    registrationId: formData.get("registrationId"),
    address: formData.get("address"),
    website: formData.get("website"),
  });
  if (!parsed.success) {
    return firstIssueFailure(parsed.error, "Check all claim fields.");
  }

  const db = getDb();
  const own = await loadOwnOpenClaim(parsed.data.claimId, ctx.user.id);
  if (!own.ok) {
    return own;
  }
  const claim = own.data;

  if (extractRegistrableDomain(parsed.data.website) !== claim.domain) {
    return {
      ok: false,
      error: {
        code: "WEBSITE_DOMAIN_MISMATCH",
        message: `Website must be on ${claim.domain}.`,
        field: "website",
      },
    };
  }

  const proof = await collectProof({
    mode: parsed.data.mode,
    claim,
    formData,
    userId: ctx.user.id,
  });
  if (!proof.ok) {
    return proof;
  }

  await db
    .update(organization)
    .set({
      legalName: parsed.data.legalName,
      registrationKind: parsed.data.registrationKind,
      registrationId: parsed.data.registrationId,
      address: parsed.data.address,
      website: parsed.data.website,
      dnsVerifiedAt: proof.dnsOk ? new Date() : undefined,
    })
    .where(eq(organization.id, claim.orgId));

  await db
    .update(orgClaim)
    .set({ authorizationDocumentId: proof.authDocId, status: "submitted" })
    .where(eq(orgClaim.id, claim.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "staff",
    action: "org.claim_submitted",
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId: claim.orgId, mode: parsed.data.mode, dnsOk: proof.dnsOk },
  });

  revalidatePath(`/org/claim/${claim.id}`);
  return {
    ok: true,
    data: {
      message: proof.dnsOk
        ? "DNS TXT verified and claim submitted for admin review."
        : "Authorization letter uploaded and claim submitted for admin review.",
      dnsVerified: proof.dnsOk,
    },
  };
}

/** Starts a takeover claim for an organization that currently has no active admin. */
export async function startTakeoverClaimAction(): Promise<ActionResult<{ claimId: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "staff") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Only staff accounts can file a takeover." } };
  }

  const domain = extractRegistrableDomain(ctx.user.email);
  if (!domain) {
    return { ok: false, error: { code: "INVALID_DOMAIN", message: "Invalid email domain." } };
  }

  const db = getDb();
  const [org] = await db
    .select()
    .from(organization)
    .where(and(eq(organization.primaryDomain, domain), eq(organization.status, "verified")))
    .limit(1);

  if (!org) {
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "No verified organization found for your domain." },
    };
  }

  const activeMembers = await db
    .select({ id: membership.id, permissions: membership.permissions, role: membership.role })
    .from(membership)
    .where(and(eq(membership.orgId, org.id), eq(membership.status, "active")));

  const hasActiveAdmin = activeMembers.some(
    (m) => m.role === "owner" || m.permissions.includes("manage_team"),
  );
  if (hasActiveAdmin) {
    return {
      ok: false,
      error: {
        code: "ADMIN_EXISTS",
        message: "This organization already has an active admin. Ask them to approve your access.",
      },
    };
  }

  const [claim] = await db
    .insert(orgClaim)
    .values({
      kind: "takeover",
      domain,
      orgId: org.id,
      claimantUserId: ctx.user.id,
      status: "pending",
      dnsToken: randomBytes(16).toString("hex"),
      expiresAt: new Date(Date.now() + CLAIM_EXPIRY_DAYS * 24 * 60 * 60_000),
    })
    .returning({ id: orgClaim.id });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "staff",
    action: "org.takeover_started",
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId: org.id },
  });

  redirect(`/org/claim/${claim.id}`);
}
