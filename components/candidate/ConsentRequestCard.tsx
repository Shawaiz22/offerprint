import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { CONSENT_FIELD_LABELS, type ConsentField } from "@/lib/consent/fields";
import { respondConsentRequestAction, revokeConsentAction } from "@/server/actions/consent-response";

type RequestView = { id: string; purpose: string; status: string; requestedFields: string[] };
type OfferChoice = { id: string; code: string; issuerNameAtIssue: string; role: string };

function ResponseForm({ req, offers }: { req: RequestView; offers: OfferChoice[] }) {
  return (
    <form
      action={async (fd) => {
        "use server";
        await respondConsentRequestAction(fd);
      }}
      className="space-y-3 border-t border-rule pt-3"
    >
      <input type="hidden" name="requestId" value={req.id} />
      <fieldset className="space-y-1">
        <legend className="font-medium text-ink">Select offers to share</legend>
        {offers.map((o) => (
          <label key={o.id} className="flex items-center gap-2">
            <input type="checkbox" name="offerIds" value={o.id} />
            <span>
              {o.code} — {o.issuerNameAtIssue} ({o.role})
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="font-medium text-ink">Select fields</legend>
        <div className="flex flex-wrap gap-3">
          {req.requestedFields.map((f) => (
            <label key={f} className="inline-flex items-center gap-1.5">
              <input type="checkbox" name="fields" value={f} defaultChecked />
              <span>{CONSENT_FIELD_LABELS[f as ConsentField] ?? f}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`days-${req.id}`} className="block font-medium text-ink">
          Access duration (days, max {CONSENT_MAX_DAYS})
        </label>
        <input
          id={`days-${req.id}`}
          name="days"
          type="number"
          min={1}
          max={CONSENT_MAX_DAYS}
          defaultValue={CONSENT_DEFAULT_DAYS}
          className="mt-1 block min-h-11 w-28 rounded-[4px] border border-rule px-3 py-1.5 tabular-nums"
        />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          name="decision"
          value="approved"
          className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-2 font-medium text-white"
        >
          Approve access
        </button>
        <button
          type="submit"
          name="decision"
          value="declined"
          className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-4 py-2 font-medium text-rejected"
        >
          Decline
        </button>
      </div>
    </form>
  );
}

function RevokeForm({ requestId }: { requestId: string }) {
  return (
    <form
      action={async (fd) => {
        "use server";
        await revokeConsentAction(fd);
      }}
    >
      <input type="hidden" name="requestId" value={requestId} />
      <button
        type="submit"
        className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-1.5 font-medium text-rejected"
      >
        Revoke access
      </button>
    </form>
  );
}

/** One consent request from a company, with approve, decline or revoke controls by status. */
export function ConsentRequestCard({
  req,
  orgName,
  offers,
}: {
  req: RequestView;
  orgName: string;
  offers: OfferChoice[];
}) {
  return (
    <div className="rounded-[8px] border border-rule bg-sheet p-5 space-y-3 text-[14px]">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <p className="font-semibold text-ink">{orgName} requested access</p>
          <p className="text-muted-ink">Purpose: {req.purpose}</p>
        </div>
        <span className="font-medium text-ink">{req.status}</span>
      </div>
      {req.status === "pending" && offers.length > 0 ? <ResponseForm req={req} offers={offers} /> : null}
      {req.status === "approved" ? <RevokeForm requestId={req.id} /> : null}
    </div>
  );
}
