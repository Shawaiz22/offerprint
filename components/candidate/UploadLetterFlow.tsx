"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PrintLoader } from "@/components/PrintLoader";
import { useActionToast } from "@/components/ToastProvider";
import { confirmSubmissionAction, uploadAndExtractAction } from "@/server/actions/submissions";

export function UploadLetterFlow() {
  const [uploadState, uploadAction, uploadPending] = useActionState(uploadAndExtractAction, null);
  const [confirmState, confirmAction, confirmPending] = useActionState(confirmSubmissionAction, null);
  useActionToast(uploadState);
  useActionToast(confirmState);

  if (uploadPending) {
    return <PrintLoader size="lg" step="Reading the letter" />;
  }

  if (confirmPending) {
    return <PrintLoader size="lg" step="Checking against the company's record" />;
  }

  if (uploadState?.ok && uploadState.data.alreadyUploadedSubmissionId) {
    return (
      <div className="animate-enter rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
        <p className="text-[16px] font-semibold text-ink">Already uploaded</p>
        <p className="text-[14px] text-muted-ink">
          You already uploaded this exact file earlier.
        </p>
        <Link
          href={`/submissions/${uploadState.data.alreadyUploadedSubmissionId}`}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
        >
          View existing result
        </Link>
      </div>
    );
  }

  if (uploadState?.ok) {
    const ext = uploadState.data.extraction;
    return (
      <form
        action={confirmAction}
        className="animate-enter rounded-[8px] border border-rule bg-sheet p-6 space-y-5"
      >
        <input type="hidden" name="documentId" value={uploadState.data.documentId} />
        <input type="hidden" name="fileSha256" value={uploadState.data.fileSha256} />
        <input type="hidden" name="pdfTextLayer" value={uploadState.data.pdfTextLayer} />
        <input type="hidden" name="extractionJson" value={JSON.stringify(ext)} />

        <div className="border-b border-rule pb-3">
          <h2 className="text-[20px] font-semibold text-ink">Confirm extracted details</h2>
          <p className="mt-1 text-[14px] text-muted-ink">
            Check each field against your letter and fix any misread values before checks run.
          </p>
        </div>

        {confirmState && !confirmState.ok ? (
          <div role="alert" className="rounded-[4px] border border-rejected bg-paper p-3 text-[14px] text-rejected">
            {confirmState.error.message}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cf-issuer" className="block text-[14px] font-medium text-ink">
              Company name
            </label>
            <input
              id="cf-issuer"
              name="issuerName"
              type="text"
              required
              defaultValue={ext.issuerName ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-email" className="block text-[14px] font-medium text-ink">
              Issuer HR email (from letter)
            </label>
            <input
              id="cf-email"
              name="issuerEmail"
              type="text"
              defaultValue={ext.issuerEmail ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-website" className="block text-[14px] font-medium text-ink">
              Issuer website
            </label>
            <input
              id="cf-website"
              name="issuerWebsite"
              type="text"
              defaultValue={ext.issuerWebsite ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-code" className="block text-[14px] font-medium text-ink">
              Offerprint code (if printed)
            </label>
            <input
              id="cf-code"
              name="offerCode"
              type="text"
              defaultValue={ext.offerCode ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-cand" className="block text-[14px] font-medium text-ink">
              Candidate name
            </label>
            <input
              id="cf-cand"
              name="candidateName"
              type="text"
              required
              defaultValue={ext.candidateName ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-role" className="block text-[14px] font-medium text-ink">
              Role
            </label>
            <input
              id="cf-role"
              name="role"
              type="text"
              required
              defaultValue={ext.role ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-ctc" className="block text-[14px] font-medium text-ink">
              Annual CTC (rupees)
            </label>
            <input
              id="cf-ctc"
              name="annualCtc"
              type="number"
              required
              min={1}
              defaultValue={ext.annualCtc ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-fixed" className="block text-[14px] font-medium text-ink">
              Annual fixed (rupees)
            </label>
            <input
              id="cf-fixed"
              name="annualFixed"
              type="number"
              required
              min={0}
              defaultValue={ext.annualFixed ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-var" className="block text-[14px] font-medium text-ink">
              Annual variable (rupees)
            </label>
            <input
              id="cf-var"
              name="annualVariable"
              type="number"
              min={0}
              defaultValue={ext.annualVariable ?? 0}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-date" className="block text-[14px] font-medium text-ink">
              Offer date
            </label>
            <input
              id="cf-date"
              name="offerDate"
              type="date"
              required
              defaultValue={ext.offerDate ?? new Date().toISOString().slice(0, 10)}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-join" className="block text-[14px] font-medium text-ink">
              Joining date
            </label>
            <input
              id="cf-join"
              name="joiningDate"
              type="date"
              defaultValue={ext.joiningDate ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
            />
          </div>
          <div>
            <label htmlFor="cf-exp" className="block text-[14px] font-medium text-ink">
              Expiry date
            </label>
            <input
              id="cf-exp"
              name="expiryDate"
              type="date"
              defaultValue={ext.expiryDate ?? ""}
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={confirmPending}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95"
        >
          Check this letter
        </button>
      </form>
    );
  }

  return (
    <form action={uploadAction} className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
      {uploadState && !uploadState.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-paper p-3 text-[14px] text-rejected">
          {uploadState.error.message}
        </div>
      ) : null}

      <div>
        <label htmlFor="letter-file" className="block text-[14px] font-medium text-ink">
          Offer letter file
        </label>
        <p className="mt-0.5 text-[12.8px] text-muted-ink">
          PDF, PNG, JPEG, or WebP up to 2 MB. Encrypted at rest.
        </p>
        <input
          id="letter-file"
          name="letterFile"
          type="file"
          required
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="mt-2.5 block w-full rounded-[4px] border border-dashed border-rule bg-paper p-4 text-[14px]"
        />
      </div>

      <button
        type="submit"
        disabled={uploadPending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95"
      >
        Upload and read letter
      </button>
    </form>
  );
}
