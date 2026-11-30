import { formatIstDate } from "@/lib/format";
import { companyCaseAnswerAction, fileAppealAction, respondToCaseAction } from "@/server/actions/fraud-participant";

type CaseSummaryData = {
  status: string;
  targetType: string;
  description: string;
  responseDueAt: Date | null;
  decision: string | null;
  decisionReason: string | null;
};

const TEXTAREA_CLASS = "mt-1 block w-full rounded-[4px] border border-rule p-3 text-[14px]";
const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white";

/** Facts of a fraud case that every participant may see. */
export function CaseSummary({ fc }: { fc: CaseSummaryData }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-2 text-[14px]">
      <p>
        Status: <strong className="text-ink">{fc.status}</strong> · Target: <strong>{fc.targetType}</strong>
      </p>
      <p className="text-muted-ink">{fc.description}</p>
      {fc.responseDueAt ? <p className="text-pending">Response due by {formatIstDate(fc.responseDueAt)}</p> : null}
      {fc.decision ? (
        <p className="font-medium text-ink">
          Decision: {fc.decision} — {fc.decisionReason}
        </p>
      ) : null}
    </section>
  );
}

/** Lets the reported person answer the case. */
export function TargetResponseSection({ caseId, existing }: { caseId: string; existing: string | null }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Your response</h2>
      <form
        action={async (fd) => {
          "use server";
          await respondToCaseAction(fd);
        }}
        className="space-y-3"
      >
        <input type="hidden" name="caseId" value={caseId} />
        <label htmlFor="target-response" className="block text-[14px] font-medium text-ink">
          What happened
        </label>
        <textarea
          id="target-response"
          name="targetResponse"
          rows={4}
          required
          maxLength={2000}
          defaultValue={existing ?? ""}
          placeholder="Explain what happened and reference any evidence..."
          className={TEXTAREA_CLASS}
        />
        <button type="submit" className={PRIMARY_BUTTON}>
          Submit response
        </button>
      </form>
    </section>
  );
}

/** Asks an organization admin whether a reported staff member acted alone. */
export function OrgStatementSection({ caseId }: { caseId: string }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
      <h2 className="text-[20px] font-semibold text-ink">Organization statement</h2>
      <p className="text-[14px] text-muted-ink">
        Did this staff member act alone or was the action authorized by the company?
      </p>
      <form
        action={async (fd) => {
          "use server";
          await companyCaseAnswerAction(fd);
        }}
        className="flex gap-3"
      >
        <input type="hidden" name="caseId" value={caseId} />
        <button
          type="submit"
          name="companyResponse"
          value="acted_alone"
          className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-4 py-2 text-[14px] font-medium text-ink"
        >
          Acted alone
        </button>
        <button
          type="submit"
          name="companyResponse"
          value="authorized"
          className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-2 text-[14px] font-medium text-rejected"
        >
          Authorized by the company
        </button>
      </form>
    </section>
  );
}

/** Lets the reported person appeal a decision. */
export function AppealSection({ caseId }: { caseId: string }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">File an appeal</h2>
      <form
        action={async (fd) => {
          "use server";
          await fileAppealAction(fd);
        }}
        className="space-y-3"
      >
        <input type="hidden" name="caseId" value={caseId} />
        <label htmlFor="appeal-text" className="block text-[14px] font-medium text-ink">
          Why this decision should change
        </label>
        <textarea
          id="appeal-text"
          name="appealText"
          rows={3}
          required
          maxLength={2000}
          placeholder="Explain why this decision should be reconsidered (within 14 days)..."
          className={TEXTAREA_CLASS}
        />
        <button type="submit" className={PRIMARY_BUTTON}>
          Submit appeal
        </button>
      </form>
    </section>
  );
}
