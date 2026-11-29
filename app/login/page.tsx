import Link from "next/link";
import { LoginForm } from "@/components/auth/LoginForm";

export const instant = false;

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

        <section
          aria-labelledby="demo-accounts-heading"
          className="mt-6 rounded-[8px] border border-rule bg-sheet p-5 text-[13px]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="demo-accounts-heading" className="text-[16px] font-semibold text-ink">
              Demo accounts
            </h2>
            <span className="rounded-[4px] border border-rule bg-paper px-2 py-0.5 text-[12px] text-muted-ink">
              Demo data
            </span>
          </div>
          <p className="mt-1 text-muted-ink">
            Shared password:{" "}
            <span className="font-mono text-ink">
              {process.env.DEMO_PASSWORD || "Offerprint@Demo2026"}
            </span>
          </p>
          <ul className="mt-3 space-y-1.5 text-ink">
            <li>
              <strong>Candidate:</strong>{" "}
              <span className="font-mono">riya.verma@inbox.example</span>
            </li>
            <li>
              <strong>HR (Nimbus):</strong>{" "}
              <span className="font-mono">tara.joshi@nimbusledger.example</span>
            </li>
            <li>
              <strong>Coordinator:</strong>{" "}
              <span className="font-mono">meera.rao@riverbendit.example</span>
            </li>
            <li>
              <strong>Platform admin:</strong>{" "}
              <span className="font-mono">admin@offerprint.example</span>
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
