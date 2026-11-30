import Link from "next/link";
import { AdminClaimReviewCard } from "@/components/admin/AdminClaimReviewCard";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { StatStrip } from "@/components/StatStrip";
import { decideOrgChangeAction } from "@/server/actions/org/settings";

type CaseRow = { id: string; targetType: string; targetDomain: string | null; status: string; description: string };
type ClaimRow = {
  claim: { id: string; kind: "new_org" | "takeover"; status: string; domain: string; authorizationDocumentId: string | null };
  org: {
    displayName: string;
    legalName: string | null;
    registrationKind: string | null;
    registrationId: string | null;
    website: string | null;
    dnsVerifiedAt: Date | null;
  };
  claimantName: string;
  claimantEmail: string;
};
type ChangeRow = {
  cr: { id: string; field: string; oldValue: string | null; newValue: string; reason: string; proofDocumentId: string };
  orgName: string;
};

const EMPTY_NOTE = "rounded-[8px] border border-rule bg-sheet p-5 text-[14px] text-muted-ink";

/** Three counters at the top of the admin register. */
export function QueueCounts({ cases, claims, changes }: { cases: number; claims: number; changes: number }) {
  return (
    <StatStrip
      label="Queue counts"
      items={[
        { label: "Open fraud cases & appeals", value: cases },
        { label: "Pending org claims", value: claims },
        { label: "Change requests", value: changes },
      ]}
    />
  );
}

/** Open fraud cases and appeals with a link to review each. */
export function FraudCaseQueue({ cases }: { cases: CaseRow[] }) {
  return (
    <section aria-labelledby="admin-cases-heading" className="space-y-4">
      <h2 id="admin-cases-heading" className="text-[20px] font-semibold text-ink">
        Fraud cases &amp; appeals ({cases.length})
      </h2>
      {cases.length === 0 ? (
        <EmptyPrintState
          title="No open fraud cases or appeals"
          description="System-opened cases and user reports waiting for review appear here."
        />
      ) : (
        <ul className="divide-y divide-rule rounded-[8px] border border-rule bg-sheet">
          {cases.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-[14px]">
              <div>
                <p className="font-medium text-ink">
                  {c.targetType} {c.targetDomain ? `(${c.targetDomain})` : ""} · {c.status}
                </p>
                <p className="text-muted-ink">{c.description.slice(0, 120)}</p>
              </div>
              <Link href={`/admin/cases/${c.id}`} className="text-stamp underline">
                Review case
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Organization claims waiting for a platform admin decision. */
export function ClaimQueue({ claims }: { claims: ClaimRow[] }) {
  return (
    <section aria-labelledby="admin-claims-heading" className="space-y-4">
      <h2 id="admin-claims-heading" className="text-[20px] font-semibold text-ink">
        Organization claims ({claims.length})
      </h2>
      {claims.length === 0 ? (
        <p className={EMPTY_NOTE}>No organization claims waiting for review.</p>
      ) : (
        <div className="space-y-4">
          {claims.map(({ claim, org, claimantName, claimantEmail }) => (
            <AdminClaimReviewCard
              key={claim.id}
              claimId={claim.id}
              kind={claim.kind}
              status={claim.status}
              domain={claim.domain}
              orgName={org.displayName}
              legalName={org.legalName}
              registrationKind={org.registrationKind}
              registrationId={org.registrationId}
              website={org.website}
              claimantName={claimantName}
              claimantEmail={claimantEmail}
              dnsVerified={org.dnsVerifiedAt !== null}
              authorizationDocumentId={claim.authorizationDocumentId}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ChangeRequestCard({ cr, orgName }: ChangeRow) {
  return (
    <div className="rounded-[8px] border border-rule bg-sheet p-5 text-[14px]">
      <p className="font-semibold text-ink">
        {orgName} — {cr.field}
      </p>
      <p className="mt-1 text-muted-ink">
        Old: {cr.oldValue || "—"} → New: <strong className="text-ink">{cr.newValue}</strong>
      </p>
      <p className="mt-1">Reason: {cr.reason}</p>
      <p className="mt-1">
        <a href={`/api/documents/${cr.proofDocumentId}`} target="_blank" rel="noreferrer" className="text-stamp underline">
          Open proof document
        </a>
      </p>
      <form
        action={async (fd) => {
          "use server";
          await decideOrgChangeAction(fd);
        }}
        className="mt-3 flex flex-wrap gap-2"
      >
        <input type="hidden" name="requestId" value={cr.id} />
        <button
          type="submit"
          name="decision"
          value="approved"
          className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-1.5 text-[14px] font-medium text-white"
        >
          Approve
        </button>
        <button
          type="submit"
          name="decision"
          value="rejected"
          className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-1.5 text-[14px] font-medium text-rejected"
        >
          Reject
        </button>
      </form>
    </div>
  );
}

/** Locked-field change requests waiting for a platform admin decision. */
export function ChangeRequestQueue({ changes }: { changes: ChangeRow[] }) {
  return (
    <section aria-labelledby="admin-changes-heading" className="space-y-4">
      <h2 id="admin-changes-heading" className="text-[20px] font-semibold text-ink">
        Locked-field change requests ({changes.length})
      </h2>
      {changes.length === 0 ? (
        <p className={EMPTY_NOTE}>No change requests waiting for review.</p>
      ) : (
        <div className="space-y-4">
          {changes.map((row) => (
            <ChangeRequestCard key={row.cr.id} {...row} />
          ))}
        </div>
      )}
    </section>
  );
}
