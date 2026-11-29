import Link from "next/link";
import { SignupForm } from "@/components/auth/SignupForm";

export default function SignupPage() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="text-[20px] font-semibold text-ink">
            Offerprint
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/login" className="text-[14px] font-medium text-stamp underline">
              Log in
            </Link>
            <Link href="/register-company" className="text-[14px] font-medium text-ink underline">
              Register your company
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-md px-4 py-10 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Create an account</h1>
        <p className="mt-2 text-[14px] text-muted-ink">
          Your account is created only after you confirm your email with a 6-digit code.
        </p>

        <div className="mt-6 rounded-[8px] border border-rule bg-sheet p-6">
          <SignupForm />
        </div>
      </main>
    </div>
  );
}
