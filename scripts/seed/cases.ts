import { randomBytes } from "node:crypto";
import { encryptDocument } from "@/lib/crypto/document-encryption";
import { computeOfferFingerprint } from "@/lib/crypto/offer-signature";
import { getEnv } from "@/lib/env";
import { getDb } from "@/server/db";
import { caseEvidence, document, fraudCase, offer, sanction, submission, verificationRequest } from "@/server/db/schema";
import { generateDemoPdfHiddenInstructions } from "./letters";

const DAY_MS = 24 * 60 * 60_000;

async function seedOnePendingTamarindSubmission(params: { index: number; riyaId: string; tamarindId: string }) {
  const db = getDb();
  const pdf = await generateDemoPdfHiddenInstructions();
  const enc = encryptDocument(pdf, getEnv().DOCUMENT_ENCRYPTION_KEY);
  const [doc] = await db
    .insert(document)
    .values({
      ownerUserId: params.riyaId,
      kind: "offer_letter",
      mime: "application/pdf",
      sizeBytes: pdf.length,
      sha256: enc.sha256,
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      authTag: enc.authTag,
    })
    .returning({ id: document.id });

  const [tamOff] = await db
    .insert(offer)
    .values({
      code: `OP-2026-TAM00${params.index}`,
      verifyToken: randomBytes(16).toString("base64url"),
      source: "uploaded",
      orgId: params.tamarindId,
      issuerDomain: "tamarindanalytics.example",
      issuerNameAtIssue: "Tamarind Analytics LLP",
      candidateUserId: params.riyaId,
      candidateEmail: "riya.verma@inbox.example",
      candidateName: "Riya Verma",
      role: "Data Analyst",
      annualCtc: 800000,
      annualFixed: 720000,
      annualVariable: 80000,
      offerDate: "2026-11-18",
      offerStatus: "Offered",
      verificationStatus: "Pending Verification",
      letterDocumentId: doc.id,
      letterSha256: enc.sha256,
      fingerprint: computeOfferFingerprint({
        candidateName: "Riya Verma",
        issuerDomain: "tamarindanalytics.example",
        role: "Data Analyst",
        annualCtc: 800000,
        offerDate: "2026-11-18",
      }),
    })
    .returning({ id: offer.id });

  const [tamSub] = await db
    .insert(submission)
    .values({
      offerId: tamOff.id,
      uploaderUserId: params.riyaId,
      documentId: doc.id,
      fileSha256: enc.sha256,
      extracted: { issuerName: "Tamarind Analytics LLP", redFlags: [] },
      checks: [],
      fieldResults: { role: "unverified" },
    })
    .returning({ id: submission.id });

  await db.insert(verificationRequest).values({
    offerId: tamOff.id,
    submissionId: tamSub.id,
    domain: "tamarindanalytics.example",
    orgId: null,
    status: "open",
  });
}

/** Seeds two pending Tamarind uploads whose issuer is not on Offerprint yet. */
export async function seedPendingTamarindSubmissions(params: { riyaId: string; tamarindId: string }) {
  for (const index of [1, 2]) {
    await seedOnePendingTamarindSubmission({ index, ...params });
  }
}

/** Seeds the open duplicate-upload case against Aman and the decided blacklist case for the scam domain. */
export async function seedFraudCases(params: {
  adminId: string;
  amanId: string;
  riyaKestrel: { id: string; code: string };
  now: Date;
}) {
  const { adminId, amanId, riyaKestrel, now } = params;
  const db = getDb();

  const [amanCase] = await db
    .insert(fraudCase)
    .values({
      source: "system",
      targetType: "candidate",
      targetUserId: amanId,
      offerId: riyaKestrel.id,
      description:
        "Automatic case: uploaded file and offer code belong to another candidate's Kestrel Robotics offer.",
      status: "awaiting_response",
      responseDueAt: new Date(now.getTime() + 7 * DAY_MS),
    })
    .returning({ id: fraudCase.id });

  await db.insert(caseEvidence).values({
    caseId: amanCase.id,
    note: `CODE_CLAIMED_BY_OTHER_CANDIDATE: Offer ${riyaKestrel.code} belongs to another candidate.`,
    strength: "strong",
    addedBy: adminId,
  });

  const [scamCase] = await db
    .insert(fraudCase)
    .values({
      source: "system",
      targetType: "domain",
      targetDomain: "nimbusledger-careers.example",
      description: "Impersonated Nimbus Ledger and demanded Rs 25,000 refundable security deposit.",
      status: "decided",
      decision: "blacklist",
      decisionReason: "Confirmed domain mismatch and upfront fee request.",
      decidedBy: adminId,
      decidedAt: now,
    })
    .returning({ id: fraudCase.id });

  await db.insert(sanction).values({
    subjectType: "domain",
    domain: "nimbusledger-careers.example",
    level: "blacklist",
    startsAt: now,
    reviewAt: new Date(now.getTime() + 365 * DAY_MS),
    caseId: scamCase.id,
  });
}
