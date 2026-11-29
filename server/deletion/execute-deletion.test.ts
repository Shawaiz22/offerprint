import { asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { verifyAuditChain } from "@/lib/crypto/audit-chain";
import { closeDb, getDb } from "@/server/db";
import { auditEntry, offer, user, userEmail } from "@/server/db/schema";
import { executeAccountDeletion } from "./execute-deletion";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe("executeAccountDeletion (Neon)", () => {
  const testUserId = `del-test-${Date.now()}`;
  let createdOfferId: string | null = null;
  let createdAuditSeq: number | null = null;

  afterAll(async () => {
    if (hasDatabase) {
      const db = getDb();
      if (createdOfferId) {
        await db.delete(offer).where(eq(offer.id, createdOfferId));
      }
      if (createdAuditSeq !== null) {
        await db.delete(auditEntry).where(eq(auditEntry.seq, createdAuditSeq));
      }
      await db.delete(user).where(eq(user.id, testUserId));
    }
    await closeDb();
  });

  it.skipIf(!hasDatabase)(
    "anonymizes offers, deletes user_email, and keeps the audit chain valid",
    async () => {
      const db = getDb();
      await db.insert(user).values({
        id: testUserId,
        name: "Temp Candidate",
        email: `${testUserId}@inbox.example`,
        emailVerified: true,
        kind: "candidate",
        phone: "+919999999999",
        phoneHash: "temp-hash",
      });
      await db.insert(userEmail).values({
        userId: testUserId,
        email: `${testUserId}@inbox.example`,
        kind: "personal",
        verifiedAt: new Date(),
      });
      const [insertedOffer] = await db
        .insert(offer)
        .values({
          code: `OP-TEST-${Date.now()}`,
          verifyToken: `tok-${Date.now()}`,
          source: "issued",
          issuerDomain: "nimbusledger.example",
          issuerNameAtIssue: "Nimbus Ledger",
          candidateUserId: testUserId,
          candidateEmail: `${testUserId}@inbox.example`,
          candidateName: "Temp Candidate",
          role: "SDE",
          annualCtc: 900000,
          annualFixed: 800000,
          annualVariable: 100000,
          offerDate: "2026-11-29",
          offerStatus: "Offered",
          verificationStatus: "Verified",
          fingerprint: "temp-fp",
        })
        .returning({ id: offer.id });
      createdOfferId = insertedOffer.id;

      await executeAccountDeletion(testUserId);

      const [updatedUser] = await db.select().from(user).where(eq(user.id, testUserId));
      expect(updatedUser.name).toBe("Deleted user");
      expect(updatedUser.deletedAt).not.toBeNull();

      const [updatedOffer] = await db.select().from(offer).where(eq(offer.id, createdOfferId));
      expect(updatedOffer.candidateUserId).toBeNull();
      expect(updatedOffer.candidateName).toBeNull();
      expect(updatedOffer.candidateEmail).toBeNull();

      const remainingEmails = await db
        .select()
        .from(userEmail)
        .where(eq(userEmail.userId, testUserId));
      expect(remainingEmails).toHaveLength(0);

      const entries = await db.select().from(auditEntry).orderBy(asc(auditEntry.seq));
      const last = entries[entries.length - 1];
      if (last && last.entityId === testUserId) {
        createdAuditSeq = last.seq;
      }
      expect(verifyAuditChain(entries).ok).toBe(true);
    },
    20_000,
  );
});
