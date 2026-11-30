import { LandingBootPrint } from "@/components/LandingBootPrint";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { SampleLetters } from "@/components/landing/SampleLetters";
import { VerifyOfferForm } from "@/components/landing/VerifyOfferForm";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <LandingHeader />

      <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="border-t-2 border-ink border-b border-b-rule bg-sheet px-5 py-4 rounded-b-[8px]">
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-ink">
            Check an offer letter
          </h1>
          <p className="mt-2 max-w-[62ch] text-[16px] text-muted-ink">
            An offer is verified only when the company that issued it confirms it. The candidate
            decides who sees it.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="space-y-6">
            <VerifyOfferForm />
            <SampleLetters />
          </div>

          <aside aria-label="Specimen Offerprint">
            <LandingBootPrint />
          </aside>
        </div>
      </main>

      <footer className="border-t border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-[12.8px] text-muted-ink sm:px-6">
          <p>Offerprint — Transparent recruitment offer verification.</p>
          <p>Code proves what doesn&apos;t match. Only a person decides what&apos;s fraud.</p>
        </div>
      </footer>
    </div>
  );
}
