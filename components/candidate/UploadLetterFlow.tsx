"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ConfirmDetailsForm } from "@/components/candidate/ConfirmDetailsForm";
import { PrintLoader } from "@/components/PrintLoader";
import { useActionToast } from "@/components/ToastProvider";
import { confirmSubmissionAction } from "@/server/actions/submission-confirm";
import { uploadAndExtractAction } from "@/server/actions/submission-upload";

function AlreadyUploaded({ submissionId }: { submissionId: string }) {
  return (
    <div className="animate-enter rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
      <p className="text-[16px] font-semibold text-ink">Already uploaded</p>
      <p className="text-[14px] text-muted-ink">You already uploaded this exact file earlier.</p>
      <Link
        href={`/submissions/${submissionId}`}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
      >
        View existing result
      </Link>
    </div>
  );
}

function UploadForm({
  action,
  pending,
  errorMessage,
}: {
  action: (formData: FormData) => void;
  pending: boolean;
  errorMessage: string | null;
}) {
  return (
    <form action={action} className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
      {errorMessage ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-paper p-3 text-[14px] text-rejected">
          {errorMessage}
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
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95"
      >
        Upload and read letter
      </button>
    </form>
  );
}

/** Two-step upload: read the letter with AI, let the candidate fix details, then run the checks. */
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
    return <AlreadyUploaded submissionId={uploadState.data.alreadyUploadedSubmissionId} />;
  }
  if (uploadState?.ok) {
    return (
      <ConfirmDetailsForm
        action={confirmAction}
        draft={uploadState.data}
        errorMessage={confirmState && !confirmState.ok ? confirmState.error.message : null}
        pending={confirmPending}
      />
    );
  }
  return (
    <UploadForm
      action={uploadAction}
      pending={uploadPending}
      errorMessage={uploadState && !uploadState.ok ? uploadState.error.message : null}
    />
  );
}
