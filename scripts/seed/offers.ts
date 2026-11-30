import { getDb } from "@/server/db";
import { offerBatch, userEmail } from "@/server/db/schema";
import { createIssuedOfferRow, type CreateIssuedOfferInput } from "@/server/offers/create-issued-offer";
import { ensureDemoUser, type DemoUserIds } from "./users";

interface Issuer {
  orgId: string;
  domain: string;
  name: string;
  batchId: string;
  membershipId: string;
  now: Date;
}

type OfferFields = Pick<
  CreateIssuedOfferInput,
  | "candidateName"
  | "candidateEmail"
  | "candidateUserId"
  | "role"
  | "location"
  | "annualCtc"
  | "annualFixed"
  | "annualVariable"
  | "offerDate"
  | "joiningDate"
  | "offerStatus"
>;

function issueOffer(issuer: Issuer, fields: OfferFields) {
  return getDb().transaction((tx) =>
    createIssuedOfferRow(tx, {
      orgId: issuer.orgId,
      issuerDomain: issuer.domain,
      issuerName: issuer.name,
      batchId: issuer.batchId,
      issuedByMembershipId: issuer.membershipId,
      expiresOn: "2026-12-30",
      sendAfter: issuer.now,
      sentAt: issuer.now,
      ...fields,
    }),
  );
}

async function createSentBatch(orgId: string, createdBy: string, rowCount: number, now: Date) {
  const [batch] = await getDb()
    .insert(offerBatch)
    .values({ orgId, createdBy, rowCount, status: "sent", sendAfter: now, sentAt: now })
    .returning();
  return batch;
}

const GENERATED_CANDIDATES = [
  { name: "Neha Iyer", email: "neha.iyer@inbox.example", ctc: 850000, riverbend: true },
  { name: "Arjun Menon", email: "arjun.menon@inbox.example", ctc: 900000, riverbend: false },
  { name: "Zoya Qureshi", email: "zoya.qureshi@inbox.example", ctc: 980000, riverbend: true },
  { name: "Ishaan Bose", email: "ishaan.bose@inbox.example", ctc: 1000000, riverbend: false },
  { name: "Kavya Pillai", email: "kavya.pillai@inbox.example", ctc: 1020000, riverbend: true },
  { name: "Rohan Gupta", email: "rohan.gupta@inbox.example", ctc: 1050000, riverbend: false },
];

interface OrgRefs {
  nimbus: { id: string };
  kestrel: { id: string };
  brightpath: { id: string };
}
interface MembershipRefs {
  kabirMem: { id: string };
  devMem: { id: string };
  brightMem: { id: string };
}

async function seedNamedCandidateOffers(nimbus: Issuer, kestrel: Issuer, ids: DemoUserIds) {
  const riyaNimbus = await issueOffer(nimbus, {
    candidateName: "Riya Verma",
    candidateEmail: "riya.verma@inbox.example",
    candidateUserId: ids.riya,
    role: "Software Engineer",
    location: "Pune",
    annualCtc: 950000,
    annualFixed: 850000,
    annualVariable: 100000,
    offerDate: "2026-11-15",
    joiningDate: "2027-06-01",
    offerStatus: "Offered",
  });
  const riyaKestrel = await issueOffer(kestrel, {
    candidateName: "Riya Verma",
    candidateEmail: "riya.verma@inbox.example",
    candidateUserId: ids.riya,
    role: "Embedded Engineer",
    location: "Bengaluru",
    annualCtc: 1100000,
    annualFixed: 1000000,
    annualVariable: 100000,
    offerDate: "2026-11-12",
    joiningDate: "2027-06-15",
    offerStatus: "Accepted",
  });
  await issueOffer(kestrel, {
    candidateName: "Aman Khanna",
    candidateEmail: "aman.khanna@inbox.example",
    candidateUserId: ids.aman,
    role: "Embedded Engineer",
    location: "Bengaluru",
    annualCtc: 1050000,
    annualFixed: 950000,
    annualVariable: 100000,
    offerDate: "2026-11-14",
    joiningDate: "2027-06-15",
    offerStatus: "Offered",
  });
  return { riyaNimbus, riyaKestrel };
}

async function seedGeneratedNimbusOffers(nimbus: Issuer, password: string) {
  for (const [i, g] of GENERATED_CANDIDATES.entries()) {
    const uid = await ensureDemoUser({
      name: g.name,
      email: g.email,
      password,
      kind: "candidate",
      phone: `+91900000010${i}`,
    });
    if (g.riverbend) {
      await getDb()
        .insert(userEmail)
        .values({
          userId: uid,
          email: g.email.replace("@inbox.example", "@riverbendit.example"),
          kind: "college",
          verifiedAt: nimbus.now,
        })
        .onConflictDoNothing();
    }
    await issueOffer(nimbus, {
      candidateName: g.name,
      candidateEmail: g.email,
      candidateUserId: uid,
      role: "Software Engineer",
      location: "Pune",
      annualCtc: g.ctc,
      annualFixed: g.ctc - 100000,
      annualVariable: 100000,
      offerDate: "2026-11-16",
      joiningDate: "2027-06-01",
      offerStatus: i % 2 === 0 ? "Accepted" : "Offered",
    });
  }
}

async function seedKestrelAndBrightPathOffers(kestrel: Issuer, bright: Issuer) {
  for (const extra of [
    { name: "Arjun Menon", email: "arjun.menon@inbox.example", ctc: 1080000 },
    { name: "Kavya Pillai", email: "kavya.pillai@inbox.example", ctc: 1120000 },
  ]) {
    await issueOffer(kestrel, {
      candidateName: extra.name,
      candidateEmail: extra.email,
      role: "Embedded Engineer",
      location: "Bengaluru",
      annualCtc: extra.ctc,
      annualFixed: extra.ctc - 100000,
      annualVariable: 100000,
      offerDate: "2026-11-16",
      joiningDate: "2027-06-15",
    });
  }

  for (const [i, bp] of GENERATED_CANDIDATES.slice(0, 3).entries()) {
    const ctc = 360000 + i * 30000;
    await issueOffer(bright, {
      candidateName: bp.name,
      candidateEmail: bp.email,
      role: "Support Associate",
      location: "Hyderabad",
      annualCtc: ctc,
      annualFixed: ctc,
      annualVariable: 0,
      offerDate: "2026-11-10",
      joiningDate: "2027-05-01",
      offerStatus: i === 0 ? "Withdrawn" : "Offered",
    });
  }
}

/** Issues all demo offers (batches, named candidates, k-anonymity groups) and returns Riya's two letters. */
export async function seedIssuedOffers(params: {
  orgs: OrgRefs;
  memberships: MembershipRefs;
  ids: DemoUserIds;
  password: string;
  now: Date;
}) {
  const { orgs, memberships, ids, password, now } = params;
  const [nimbusBatch, kestrelBatch, brightBatch] = [
    await createSentBatch(orgs.nimbus.id, memberships.kabirMem.id, 7, now),
    await createSentBatch(orgs.kestrel.id, memberships.devMem.id, 4, now),
    await createSentBatch(orgs.brightpath.id, memberships.brightMem.id, 3, now),
  ];
  const nimbus: Issuer = {
    orgId: orgs.nimbus.id,
    domain: "nimbusledger.example",
    name: "Nimbus Ledger Pvt Ltd",
    batchId: nimbusBatch.id,
    membershipId: memberships.kabirMem.id,
    now,
  };
  const kestrel: Issuer = {
    orgId: orgs.kestrel.id,
    domain: "kestrelrobotics.example",
    name: "Kestrel Robotics Pvt Ltd",
    batchId: kestrelBatch.id,
    membershipId: memberships.devMem.id,
    now,
  };
  const bright: Issuer = {
    orgId: orgs.brightpath.id,
    domain: "brightpathstaffing.example",
    name: "BrightPath Staffing",
    batchId: brightBatch.id,
    membershipId: memberships.brightMem.id,
    now,
  };

  const riyaOffers = await seedNamedCandidateOffers(nimbus, kestrel, ids);
  await seedGeneratedNimbusOffers(nimbus, password);
  await seedKestrelAndBrightPathOffers(kestrel, bright);
  return riyaOffers;
}
