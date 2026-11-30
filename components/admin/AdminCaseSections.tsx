import { Suspense } from "react";
import { PrintLoader } from "@/components/PrintLoader";
import { decideAppealAction, freezeCaseTargetAction } from "@/server/actions/fraud-admin";
import { runCaseAssistant } from "@/server/ai/case-assistant";

type CaseData = { id: string; description: string; targetResponse: string | null; status: string; appealText: string | null };
type EvidenceRow = { id: string; strength: string; note: string; documentId: string | null };

async function CaseAssistantBody({ caseId }: { caseId: string }) {
  const assistant = await runCaseAssistant(caseId);

  if (!assistant.ok) {
    return <p className="text-[14px] text-muted-ink">{assistant.message}</p>;
  }

  return (
    <div className="animate-enter space-y-3 text-[14px]">
      <p className="text-ink">{assistant.data.summary}</p>
      <ul className="space-y-2">
        {assistant.data.keyFacts.map((fact, idx) => (
          <li key={idx} className="rounded-[4px] border border-rule bg-paper p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ink">{fact.statement}</span>
              <span
                className={`rounded-[4px] border px-2 py-0.5 text-[12px] font-medium ${
                  fact.verified
                    ? "border-verified text-verified"
                    : "border-pending text-pending"
                }`}
              >
                {fact.verified ? "Checked against records" : "Not confirmed"}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-muted-ink">
              IDs: {fact.citedIds.join(", ") || "none"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Case assistant summary; facts the code could not check are marked as not confirmed. */
export function CaseAssistantSection({ caseId }: { caseId: string }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
      <h2 className="text-[20px] font-semibold text-ink">Case assistant summary</h2>
      <Suspense fallback={<PrintLoader size="sm" step="Summarizing case evidence" />}>
        <CaseAssistantBody caseId={caseId} />
      </Suspense>
    </section>
  );
}

/** Case description, the target's response and the freeze control for new reports. */
export function CaseDetailsSection({ fc }: { fc: CaseData }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3 text-[14px]">
      <h2 className="text-[20px] font-semibold text-ink">Case details</h2>
      <p>{fc.description}</p>
      {fc.targetResponse ? (
        <div className="rounded-[4px] border border-rule bg-paper p-3">
          <p className="font-medium text-ink">Target response</p>
          <p className="mt-1 text-muted-ink">{fc.targetResponse}</p>
        </div>
      ) : null}
      {fc.status === "reported" ? (
        <form
          action={async (fd) => {
            "use server";
            await freezeCaseTargetAction(fd);
          }}
        >
          <input type="hidden" name="caseId" value={fc.id} />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-[4px] border border-pending px-4 py-2 text-[14px] font-medium text-pending hover:bg-paper"
          >
            Freeze target &amp; open 7-day response window
          </button>
        </form>
      ) : null}
    </section>
  );
}

/** Evidence attached to the case, each with its strength and an optional document link. */
export function EvidenceSection({ evidences }: { evidences: EvidenceRow[] }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
      <h2 className="text-[20px] font-semibold text-ink">Evidence ({evidences.length})</h2>
      {evidences.length === 0 ? (
        <p className="text-[14px] text-muted-ink">No evidence attached yet.</p>
      ) : (
        <ul className="divide-y divide-rule text-[14px]">
          {evidences.map((ev) => (
            <li key={ev.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span>
                <strong className="uppercase text-[12px]">{ev.strength}</strong> — {ev.note}
              </span>
              {ev.documentId ? (
                <a
                  href={`/api/documents/${ev.documentId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-stamp underline"
                >
                  View document
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Appeal text with the two admin decisions. */
export function AppealReviewSection({ fc }: { fc: CaseData }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3 text-[14px]">
      <h2 className="text-[20px] font-semibold text-ink">Appeal review</h2>
      <p>{fc.appealText}</p>
      <form
        action={async (fd) => {
          "use server";
          await decideAppealAction(fd);
        }}
        className="flex gap-3"
      >
        <input type="hidden" name="caseId" value={fc.id} />
        <button
          type="submit"
          name="appealDecision"
          value="upheld"
          className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-2 font-medium text-rejected"
        >
          Uphold decision
        </button>
        <button
          type="submit"
          name="appealDecision"
          value="reinstated"
          className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-2 font-medium text-white"
        >
          Reinstate target
        </button>
      </form>
    </section>
  );
}
