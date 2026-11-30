import Link from "next/link";

/** Plain result page for the public lookup: a heading, one sentence and an optional way back. */
export function LookupMessage({
  title,
  body,
  link,
}: {
  title: string;
  body: string;
  link?: { href: string; label: string };
}) {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-[25px] font-semibold text-ink">{title}</h1>
        <p className="mt-2 text-[14px] text-muted-ink">{body}</p>
        {link ? (
          <Link href={link.href} className="mt-4 inline-block text-[14px] text-stamp underline">
            {link.label}
          </Link>
        ) : null}
      </main>
    </div>
  );
}
