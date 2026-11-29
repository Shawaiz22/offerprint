import Link from "next/link";
import { RegisterCompanyForm } from "@/components/auth/RegisterCompanyForm";

export default function RegisterCompanyPage() {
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
            <Link href="/signup" className="text-[14px] font-medium text-ink underline">
              Candidate or staff signup
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-lg px-4 py-10 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Register your organization</h1>
        <p className="mt-2 text-[14px] text-muted-ink">
          First verify your work email, then prove you can act for your domain via DNS or an
          authorization letter.
        </p>

        <div className="mt-6 rounded-[8px] border border-rule bg-sheet p-6">
          <RegisterCompanyForm />
        </div>
      </main>
    </div>
  );
}
