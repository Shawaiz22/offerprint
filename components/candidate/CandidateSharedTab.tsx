import { ShareLinkForm } from "@/components/candidate/ShareLinkForm";
import { formatIstDate } from "@/lib/format";
import { revokeShareLinkAction } from "@/server/actions/share-links";

type LinkRow = {
  link: { id: string; fields: string[]; revokedAt: Date | null; expiresAt: Date };
  code: string;
  issuer: string;
};
type OfferChoice = { id: string; code: string; issuerNameAtIssue: string; role: string };

function ShareLinkItem({ link, code, issuer }: LinkRow) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <p className="font-medium text-ink">
          {code} — {issuer}
        </p>
        <p className="text-[12.8px] text-muted-ink">
          Fields: {link.fields.join(", ")} ·{" "}
          {link.revokedAt ? "Revoked" : `Expires ${formatIstDate(link.expiresAt)}`}
        </p>
      </div>
      {!link.revokedAt ? (
        <form
          action={async (fd) => {
            "use server";
            await revokeShareLinkAction(fd);
          }}
        >
          <input type="hidden" name="linkId" value={link.id} />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-3 text-[12.8px] text-rejected"
          >
            Revoke
          </button>
        </form>
      ) : null}
    </li>
  );
}

/** Shared tab: create a share link and list existing ones with revoke controls. */
export function CandidateSharedTab({ offers, links }: { offers: OfferChoice[]; links: LinkRow[] }) {
  return (
    <div className="space-y-6">
      {offers.length > 0 ? (
        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-4 text-[20px] font-semibold text-ink">Create a share link</h2>
          <ShareLinkForm
            offers={offers.map((o) => ({
              id: o.id,
              code: o.code,
              issuerNameAtIssue: o.issuerNameAtIssue,
              role: o.role,
            }))}
          />
        </section>
      ) : null}
      <section className="rounded-[8px] border border-rule bg-sheet p-6">
        <h2 className="mb-3 text-[20px] font-semibold text-ink">Your share links</h2>
        {links.length === 0 ? (
          <p className="text-[14px] text-muted-ink">No share links created yet.</p>
        ) : (
          <ul className="divide-y divide-rule text-[14px]">
            {links.map((row) => (
              <ShareLinkItem key={row.link.id} {...row} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
