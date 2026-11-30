import { ConsentRequestCard } from "@/components/candidate/ConsentRequestCard";

type RequestRow = {
  req: { id: string; purpose: string; status: string; requestedFields: string[] };
  orgName: string;
};
type OfferChoice = { id: string; code: string; issuerNameAtIssue: string; role: string };

/** Requests tab: consent requests from companies, each with its response controls. */
export function CandidateRequestsTab({ requests, offers }: { requests: RequestRow[]; offers: OfferChoice[] }) {
  if (requests.length === 0) {
    return (
      <p className="rounded-[8px] border border-rule bg-sheet p-6 text-[14px] text-muted-ink">
        No consent requests from companies yet.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {requests.map(({ req, orgName }) => (
        <ConsentRequestCard key={req.id} req={req} orgName={orgName} offers={offers} />
      ))}
    </div>
  );
}
