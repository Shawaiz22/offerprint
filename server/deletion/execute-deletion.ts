import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getDb } from "@/server/db";
import {
  consentGrant,
  consentRequest,
  document,
  offer,
  shareLink,
  user,
  userEmail,
} from "@/server/db/schema";

/** Executes DPDP account deletion: deletes docs/emails, revokes shares, anonymizes offers, keeps audit chain intact. */
export async function executeAccountDeletion(userId: string): Promise<void> {
  const db = getDb();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(document)
      .set({ deletedAt: now, ciphertext: Buffer.alloc(0), iv: Buffer.alloc(0), authTag: Buffer.alloc(0) })
      .where(and(eq(document.ownerUserId, userId), isNull(document.deletedAt)));

    await tx.delete(userEmail).where(eq(userEmail.userId, userId));

    await tx
      .update(shareLink)
      .set({ revokedAt: now })
      .where(and(eq(shareLink.candidateUserId, userId), isNull(shareLink.revokedAt)));

    const reqs = await tx
      .select({ id: consentRequest.id })
      .from(consentRequest)
      .where(eq(consentRequest.candidateUserId, userId));

    for (const r of reqs) {
      await tx
        .update(consentRequest)
        .set({ status: "revoked" })
        .where(eq(consentRequest.id, r.id));
      await tx
        .update(consentGrant)
        .set({ revokedAt: now })
        .where(and(eq(consentGrant.consentRequestId, r.id), isNull(consentGrant.revokedAt)));
    }

    await tx
      .update(offer)
      .set({
        candidateUserId: null,
        candidateEmail: null,
        candidateName: null,
      })
      .where(eq(offer.candidateUserId, userId));

    await tx
      .update(user)
      .set({
        name: "Deleted user",
        email: `deleted-${userId}@deleted.invalid`,
        phone: "",
        deletedAt: now,
        deletionScheduledAt: null,
      })
      .where(eq(user.id, userId));

    await appendAuditEntry(
      {
        actorUserId: null,
        actorRole: "system",
        action: "user.deleted_anonymized",
        entityType: "user",
        entityId: userId,
        payload: {},
      },
      tx,
    );
  });
}
