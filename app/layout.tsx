import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { Suspense } from "react";
import { PrintLoader } from "@/components/PrintLoader";
import { ToastProvider } from "@/components/ToastProvider";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-ibm-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Offerprint — Your offer's fingerprint",
    template: "%s — Offerprint",
  },
  description:
    "An offer is verified only when the company that issued it confirms it. The candidate decides who sees it.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink font-sans">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <ToastProvider>
          <Suspense
            fallback={
              <div className="mx-auto max-w-md px-4 py-16">
                <PrintLoader size="sm" step="Loading Offerprint" />
              </div>
            }
          >
            {children}
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
