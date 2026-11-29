import Link from "next/link";
import { LoginForm } from "@/components/auth/LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ verified?: string; next?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="text-[20px] font-semibold text-ink">
            Offerprint
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/signup" className="text-[14px] font-medium text-stamp underline">
              Sign up
            </Link>
            <Link href="/register-company" className="text-[14px] font-medium text-ink underline">
              Register your company
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-md px-4 py-10 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Log in to Offerprint</h1>
        <p className="mt-2 text-[14px] text-muted-ink">
          Use your verified email and password.
        </p>

        {params.verified === "1" ? (
          <div
            role="status"
            className="mt-4 rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified"
          >
            Email verified. Log in with your email and password.
          </div>
        ) : null}

        <div className="mt-6 rounded-[8px] border border-rule bg-sheet p-6">
          <LoginForm nextPath={params.next} />
        </div>
      </main>
    </div>
  );
}
