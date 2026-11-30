import { formatIstDate } from "@/lib/format";

type AccessLogRow = {
  log: { id: string; fields: string[]; at: Date; via: string };
  orgName: string;
  offerCode: string;
};

/** Activity tab: which organizations viewed which fields of the candidate's offers. */
export function CandidateActivityTab({ logs }: { logs: AccessLogRow[] }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Who saw what</h2>
      {logs.length === 0 ? (
        <p className="text-[14px] text-muted-ink">No organization has viewed your data yet.</p>
      ) : (
        <ul className="divide-y divide-rule text-[14px]">
          {logs.map(({ log, orgName, offerCode }) => (
            <li key={log.id} className="py-2.5">
              <strong>{orgName}</strong> viewed {log.fields.join(", ")} on{" "}
              <span className="font-mono">{offerCode}</span> on {formatIstDate(log.at)} (via {log.via})
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
