import type { ExtractedUploadDraft } from "@/server/actions/submission-upload";

type Extraction = ExtractedUploadDraft["extraction"];
type FieldSpec = {
  id: string;
  name: string;
  label: string;
  type: "text" | "number" | "date";
  required?: boolean;
  min?: number;
  mono?: boolean;
  value: string | number;
};

const INPUT_BASE =
  "mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]";

const orEmpty = (value: string | number | null | undefined): string | number => value ?? "";

function fieldSpecs(ext: Extraction): FieldSpec[] {
  const today = new Date().toISOString().slice(0, 10);
  return [
    { id: "cf-issuer", name: "issuerName", label: "Company name", type: "text", required: true, value: orEmpty(ext.issuerName) },
    { id: "cf-email", name: "issuerEmail", label: "Issuer HR email (from letter)", type: "text", value: orEmpty(ext.issuerEmail) },
    { id: "cf-website", name: "issuerWebsite", label: "Issuer website", type: "text", value: orEmpty(ext.issuerWebsite) },
    { id: "cf-code", name: "offerCode", label: "Offerprint code (if printed)", type: "text", mono: true, value: orEmpty(ext.offerCode) },
    { id: "cf-cand", name: "candidateName", label: "Candidate name", type: "text", required: true, value: orEmpty(ext.candidateName) },
    { id: "cf-role", name: "role", label: "Role", type: "text", required: true, value: orEmpty(ext.role) },
    { id: "cf-ctc", name: "annualCtc", label: "Annual CTC (rupees)", type: "number", required: true, min: 1, value: orEmpty(ext.annualCtc) },
    { id: "cf-fixed", name: "annualFixed", label: "Annual fixed (rupees)", type: "number", required: true, min: 0, value: orEmpty(ext.annualFixed) },
    { id: "cf-var", name: "annualVariable", label: "Annual variable (rupees)", type: "number", min: 0, value: ext.annualVariable ?? 0 },
    { id: "cf-date", name: "offerDate", label: "Offer date", type: "date", required: true, value: ext.offerDate ?? today },
    { id: "cf-join", name: "joiningDate", label: "Joining date", type: "date", value: orEmpty(ext.joiningDate) },
    { id: "cf-exp", name: "expiryDate", label: "Expiry date", type: "date", value: orEmpty(ext.expiryDate) },
  ];
}

function Field({ spec }: { spec: FieldSpec }) {
  const extra = spec.type === "number" ? " tabular-nums" : spec.mono ? " font-mono" : "";
  return (
    <div>
      <label htmlFor={spec.id} className="block text-[14px] font-medium text-ink">
        {spec.label}
      </label>
      <input
        id={spec.id}
        name={spec.name}
        type={spec.type}
        required={spec.required}
        min={spec.min}
        defaultValue={spec.value}
        className={INPUT_BASE + extra}
      />
    </div>
  );
}

/** Editable form of the details read from a letter, submitted to run the checks. */
export function ConfirmDetailsForm({
  action,
  draft,
  errorMessage,
  pending,
}: {
  action: (formData: FormData) => void;
  draft: ExtractedUploadDraft;
  errorMessage: string | null;
  pending: boolean;
}) {
  return (
    <form action={action} className="animate-enter rounded-[8px] border border-rule bg-sheet p-6 space-y-5">
      <input type="hidden" name="documentId" value={draft.documentId} />
      <input type="hidden" name="fileSha256" value={draft.fileSha256} />
      <input type="hidden" name="pdfTextLayer" value={draft.pdfTextLayer} />
      <input type="hidden" name="extractionJson" value={JSON.stringify(draft.extraction)} />

      <div className="border-b border-rule pb-3">
        <h2 className="text-[20px] font-semibold text-ink">Confirm extracted details</h2>
        <p className="mt-1 text-[14px] text-muted-ink">
          Check each field against your letter and fix any misread values before checks run.
        </p>
      </div>

      {errorMessage ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-paper p-3 text-[14px] text-rejected">
          {errorMessage}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fieldSpecs(draft.extraction).map((spec) => (
          <Field key={spec.id} spec={spec} />
        ))}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95"
      >
        Check this letter
      </button>
    </form>
  );
}
