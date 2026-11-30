import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import {
  CONSENT_FIELDS,
  CONSENT_FIELD_LABELS,
  pickConsentedOfferFields,
  type OfferForConsentProjection,
} from "@/lib/consent/fields";
import { formatInr, formatIstDate } from "@/lib/format";

type ConsentedOffer = OfferForConsentProjection & {
  code: string;
  signature: string | null;
  fingerprint: string;
  verificationStatus: string;
};
type GrantCard = {
  grant: { id: string; fields: string[]; expiresAt: Date };
  req: { candidateEmail: string };
  off: ConsentedOffer;
};
type SentRequest = { id: string; candidateEmail: string; purpose: string; status: string };

function FieldValue({ value }: { value: string | number | null }) {
  return <>{typeof value === "number" ? formatInr(value) : (value ?? "—")}</>;
}

function OfferCard({ grant, req, off }: GrantCard) {
  const projected = pickConsentedOfferFields(off, grant.fields);
  const shownFields = CONSENT_FIELDS.filter((key) => key in projected);
  return (
    <div className="rounded-[8px] border border-rule bg-paper p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <OfferPrint
          seed={off.signature || off.fingerprint}
          code={off.code}
          status={off.verificationStatus as OfferPrintStatus}
          size={56}
        />
        <span className="text-[12.8px] text-muted-ink">
          For {req.candidateEmail} · Expires {formatIstDate(grant.expiresAt)}
        </span>
      </div>
      <dl className="grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-3">
        {shownFields.map((key) => (
          <div key={key} className="rounded-[4px] border border-rule bg-sheet p-3">
            <dt className="text-[12.8px] text-muted-ink">{CONSENT_FIELD_LABELS[key]}</dt>
            <dd className="mt-1 font-medium tabular-nums text-ink">
              <FieldValue value={projected[key] ?? null} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Offer cards that candidates have consented to share, limited to the approved fields. */
export function ApprovedOfferCards({ grants }: { grants: GrantCard[] }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
      <h2 className="text-[20px] font-semibold text-ink">Approved offer cards ({grants.length})</h2>
      {grants.length === 0 ? (
        <p className="text-[14px] text-muted-ink">No active consented offers yet.</p>
      ) : (
        <div className="space-y-4">
          {grants.map((g) => (
            <OfferCard key={g.grant.id} {...g} />
          ))}
        </div>
      )}
    </section>
  );
}

/** List of consent requests the organization has sent, with their status. */
export function SentRequestsSection({ requests }: { requests: SentRequest[] }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Sent requests</h2>
      {requests.length === 0 ? (
        <p className="text-[14px] text-muted-ink">No consent requests sent yet.</p>
      ) : (
        <ul className="divide-y divide-rule text-[14px]">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span>
                {r.candidateEmail} — {r.purpose}
              </span>
              <span className="font-medium text-ink">{r.status}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
