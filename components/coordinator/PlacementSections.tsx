import { EmptyPrintState } from "@/components/EmptyPrintState";
import { StatusMark } from "@/components/StatusMark";
import { formatInr } from "@/lib/format";

type Student = { userId: string; studentName: string; collegeEmail: string };
type StudentOffer = {
  id: string;
  candidateUserId: string | null;
  issuerNameAtIssue: string;
  role: string;
  offerStatus: string;
  verificationStatus: string;
  statusReason: string | null;
};
type RoleAggregate = {
  role: string;
  range: { min: number; max: number; median: number; count: number } | null;
};

const CELL = "px-3 py-2.5";
const ROW = "transition-colors duration-150 hover:bg-paper/70";
const HEADINGS = ["Student", "College email", "Company", "Offer status", "Verification"];

/** Alert list of student offers the issuer has withdrawn. */
export function WithdrawnAlerts({ offers }: { offers: StudentOffer[] }) {
  return (
    <section aria-labelledby="withdrawn-alerts-heading" className="rounded-[8px] border border-rejected bg-sheet p-5">
      <h2 id="withdrawn-alerts-heading" className="text-[16px] font-semibold text-rejected">
        Withdrawn offer alerts ({offers.length})
      </h2>
      <ul className="mt-2 space-y-1 text-[14px]">
        {offers.map((w) => (
          <li key={w.id}>
            {w.issuerNameAtIssue} ({w.role}) — {w.statusReason ?? "Withdrawn"}
          </li>
        ))}
      </ul>
    </section>
  );
}

function StudentRows({ student, offers }: { student: Student; offers: StudentOffer[] }) {
  if (offers.length === 0) {
    return (
      <tr className={ROW}>
        <td className={`${CELL} font-medium`}>{student.studentName}</td>
        <td className={CELL}>{student.collegeEmail}</td>
        <td className={`${CELL} text-muted-ink`}>—</td>
        <td className={`${CELL} text-muted-ink`}>Not placed yet</td>
        <td className={`${CELL} text-muted-ink`}>—</td>
      </tr>
    );
  }
  return offers.map((o) => (
    <tr key={o.id} className={ROW}>
      <td className={`${CELL} font-medium`}>{student.studentName}</td>
      <td className={CELL}>{student.collegeEmail}</td>
      <td className={CELL}>{o.issuerNameAtIssue}</td>
      <td className={CELL}>{o.offerStatus}</td>
      <td className={CELL}>
        <StatusMark status={o.verificationStatus} />
      </td>
    </tr>
  ));
}

/** Table of linked students and the status of each of their offers. */
export function LinkedStudentsSection({
  students,
  offers,
  domain,
}: {
  students: Student[];
  offers: StudentOffer[];
  domain: string;
}) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Linked students ({students.length})</h2>
      {students.length === 0 ? (
        <EmptyPrintState
          title="No linked students yet"
          description={`Students appear here when they verify an @${domain} email on their Offerprint account.`}
        />
      ) : (
        <div className="overflow-x-auto rounded-[4px] border border-rule">
          <table className="w-full border-collapse text-left text-[14px]">
            <caption className="sr-only">Student placement statuses</caption>
            <thead className="sticky top-0 z-10 bg-paper text-muted-ink">
              <tr className="border-b border-rule">
                {HEADINGS.map((h) => (
                  <th key={h} scope="col" className={`${CELL} font-medium`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule bg-sheet">
              {students.map((s) => (
                <StudentRows key={s.userId} student={s} offers={offers.filter((o) => o.candidateUserId === s.userId)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Campus compensation ranges per role, shown only when enough offers exist. */
export function CampusAggregatesSection({ aggregates }: { aggregates: RoleAggregate[] }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Campus CTC aggregates (3+ offers)</h2>
      {aggregates.length === 0 ? (
        <p className="text-[14px] text-muted-ink">Fewer than 3 verified offers in any single role so far.</p>
      ) : (
        <ul className="divide-y divide-rule text-[14px]">
          {aggregates.map((item) => (
            <li key={item.role} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span className="font-medium">{item.role}</span>
              {item.range ? (
                <span className="tabular-nums text-muted-ink">
                  {formatInr(item.range.min)} – {formatInr(item.range.max)} (median {formatInr(item.range.median)},{" "}
                  {item.range.count} offers)
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
