import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="text-[20px] font-semibold text-ink">
            Offerprint
          </Link>
          <Link href="/login" className="text-[14px] font-medium text-stamp underline">
            Back to log in
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-md px-4 py-10 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Reset password</h1>
        <p className="mt-2 text-[14px] text-muted-ink">
          Enter your email to receive a 6-digit password reset code.
        </p>

        <div className="mt-6 rounded-[8px] border border-rule bg-sheet p-6">
          <ResetPasswordForm />
        </div>
      </main>
    </div>
  );
}
