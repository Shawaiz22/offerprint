import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { UploadLetterFlow } from "@/components/candidate/UploadLetterFlow";
import { requireSession } from "@/server/auth/guards";

export const instant = false;

export default async function CandidateUploadPage() {
  const session = await requireSession();
  if (session.user.kind !== "candidate") {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-[25px] font-semibold text-ink">Upload an offer letter</h1>
          <p className="mt-1 text-[14px] text-muted-ink">
            Your file is stored encrypted. Uploading for verification shares the letter only with the
            company named on it.
          </p>
        </div>

        <UploadLetterFlow />
      </main>
    </div>
  );
}
