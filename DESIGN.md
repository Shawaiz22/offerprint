# DESIGN.md: how Offerprint looks and reads

Goal: a shortlister opens the app for a few seconds and sees a calm, official tool made for this
problem, not a generic AI-made dashboard. Spend boldness in one place (the print). Everything else
stays quiet.

## 1. People and where they use it

| Person | Device and place | What they need in the first 5 seconds |
|---|---|---|
| Riya, final-year student during campus placements | Android phone, 360 px, hostel or corridor, sometimes bright light | "Is this offer real, and who has seen my data?" |
| Kabir, HR at a mid-size company | Laptop, 1280 px, office, many rows | "Issue these offers safely, clear my verification queue" |
| Meera, placement coordinator | Laptop at the placement cell | "Who is placed, which offers were withdrawn" |
| Platform admin | Laptop | "What is waiting for my decision, and what is the evidence" |

Language: English UI. Plain words a student or HR person already uses: offer letter, CTC, fixed,
variable, joining date, letterhead, placement cell.

## 2. Three real objects the design comes from

1. The offer letter on letterhead: white paper, a clear header block, numbers in neat columns.
2. The ink pad and thumbprint used to sign official papers in India: the print as proof of a person.
3. The office register and stamped receipt: ruled lines, a stamp mark, a running record.

Palette, type and the signature element come from these.

## 3. Tokens

### Color (light)

| Token | Hex | Use |
|---|---|---|
| `paper` | `#F6F7F4` | Page background (cool off-white, not cream) |
| `sheet` | `#FFFFFF` | Cards, panels, tables |
| `ink` | `#17212B` | Text, the print in Verified state |
| `rule` | `#D6DBD6` | Borders, table rules |
| `muted-ink` | `#55606B` | Secondary text |
| `stamp` | `#1F4E9C` | Primary actions, links, focus ring (ink-pad blue, not indigo or purple) |

Status colors (always with text and a shape, never alone):

| Token | Hex | Status |
|---|---|---|
| `verified` | `#1E7A4C` | Verified, check passed |
| `pending` | `#8A5A00` | Pending Verification, needs review |
| `rejected` | `#B3261E` | Rejected, check failed |
| `expired` | `#5F6B76` | Expired, Withdrawn |

Optional dark theme: define the same token names with dark values under
`prefers-color-scheme: dark`. Do it only after all features work.

### Type

- One family: IBM Plex Sans (400, 500, 600), via `next/font/google`, with `font-variant-numeric:
  tabular-nums` on all numbers, money and dates.
- IBM Plex Mono only for offer codes (`OP-2026-000042`) and hashes. Nowhere else.
- Scale (1.25): 12.8 caption, 14 small, 16 body, 20 section, 25 page title, 32 landing title.
- Line length under 75 characters for text blocks. Sentence case everywhere.

### Shape and space

- Radius by hierarchy: 4 px inputs and buttons, 8 px cards and panels, full circle only for the
  print. Not the same radius on everything.
- Borders (`rule`) instead of shadows. A shadow only on menus and dialogs.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48.
- Layout: left aligned. Mobile first at 360 px. Candidate screens are a single column. HR and admin
  screens are table first, with a detail panel on wide screens.

## 4. Signature element: the print and the receipt

### The print

Every offer has a print: an SVG pattern like thumbprint ridges, generated from the offer's
signature hash (or fingerprint hash for unsigned submissions). Same offer, same print, every time.
Two offers never look the same.

- Built by `src/lib/print/build-print-paths.ts` (pure, tested): 10 to 12 concentric elliptical
  arcs; each arc's start angle, length and gap come from bytes of the hash.
- States:
  - Verified: solid `ink` strokes, with a green "Verified" stamp label beside it
  - Pending Verification: dashed `pending` strokes
  - Rejected: `rejected` strokes with widened gaps and one diagonal cut line
  - Expired or Withdrawn: `expired` strokes at reduced contrast (still at least 3:1)
- Always paired with the status in text. `role="img"` and
  `aria-label="Offer print for OP-2026-000042, Verified"`.
- Sizes: 56 px in lists, 160 px on the offer page and the public verify page.

### The receipt

The list of checks under the print, styled like a stamped register slip:
- Summary line first: "7 of 9 checks passed. 1 needs review."
- Groups in this order, sentence case headings: "Proven", "Strong signals", "Suggestions from AI".
- Each row: a mark (filled check, cross, or exclamation in a circle), one plain sentence, and a link
  to the evidence (audit entry, issued record, matching upload).
- Field table below: each field with "Verified", "Mismatch" or "Claimed by candidate".

### The one signature motion

When a check result first appears, the print's ridges appear from the center outward
(opacity and scale only, 600 ms total). Respect reduced motion (show instantly). This is the only
decorative motion in the app. Other motion only answers an action (a panel opening, a row
appearing after an action).

## 5. Key screens

- Landing (`/`): the main action first. "Check an offer letter" with two paths: scan the QR on the
  letter, or enter the offer code and the candidate email. Header: Log in, Sign up, Register your
  company. A short line under the wordmark: "Your offer's fingerprint." No marketing hero, no
  feature cards.
- Verify page (`/verify/[token]`): big print, issuer, issue date, status, CTC match box.
- Candidate home: list of offer cards (print, company, role, status in text), "Upload a letter"
  as the one primary action. Tabs via URL: Offers, Requests, Shared, Activity.
- Upload flow: file, extracted fields to confirm, then the result with print and receipt.
- Compare: offers side by side, each with a bar showing where it sits in the verified range.
- HR home: verification queue count, recent batches, "Issue an offer". Issue form, CSV preview
  table with row flags, batch page with the countdown, Undo batch and Send now.
- Checks (HR): consent requests and approved offer cards.
- Company admin: team, join requests, settings with locked fields and "Request change".
- Coordinator: students table (placed or not, company, status), withdrawn alerts, aggregates.
- Platform admin: queues on the left (claims, changes, takeovers, cases, appeals), detail on the
  right with evidence and the case assistant summary. Audit chain check page.

## 6. States (design all of them)

- Empty: say what to do. "No offers yet. Upload a letter you received, or wait for a company to send
  one to {email}."
- Loading: skeletons shaped like the real result (print circle, receipt rows).
- Error: what happened and what to do next. "We couldn't read this file. Upload a PDF, PNG or JPEG
  under 2 MB."
- AI unavailable: "Reading the letter failed. Try again in a minute." with a retry button. Never
  invented text.
- Demo data: a small "Demo data" label on demo orgs, users and offers.

## 7. Banned visual defaults

- Purple, indigo or blue-to-purple gradients. Gradient text. Aurora or mesh backgrounds.
- Glassmorphism, glowing borders, spotlight hovers, shimmer buttons.
- Inter or Geist. Default shadcn grey with no custom tokens.
- Three identical feature cards. Bento grids without a reason.
- Same radius and same soft shadow on everything.
- All caps tracked eyebrow labels. One highlighted word in a headline.
- Sparkle icons, "Powered by AI" badges, robot icons, emoji in headings or UI.
- Icons in tinted rounded squares on every item.
- Fade-up on every section. Hover lift on every card.
- Cream background with serif and terracotta. Near-black with neon green.
- Arrows on every button. Middle-dot meta strings ("Fast · Secure · Smart").
- Numbered markers (01, 02, 03) unless the content is really a sequence.
- Components copied from Aceternity UI or Magic UI style libraries.
- Big marketing hero on a tool. Monospace for general small labels.

## 8. Copy rules

- Plain words, short sentences, active voice, sentence case.
- Buttons say what happens: "Check this letter", "Issue 40 offers", "Send for review",
  "Approve access", "Undo batch", "Send now", "Request change".
- The same action keeps its name through the flow: button "Withdraw offer", toast "Offer withdrawn".
- Errors: what happened and what to do. No "Oops", no apologies.
- Never call a person or letter "fake" or "fraud" in the UI unless a platform admin decided so.
  Use "doesn't match", "needs review", "signs of a scam".
- Banned words: seamless, leverage, empower, revolutionize, cutting-edge, robust, unlock, elevate,
  harness, delve, game-changer, next-gen, effortless, magic, AI-powered.
- No "Not just X, it's Y". No lists of three for rhythm. Few em dashes.

## 9. Checks during the build

After each screen: screenshot at 360 px and 1280 px (browser agent). Compare with this file and the
banned list. Ask: "Would a designer know this was AI-made?" If yes, find the tell and remove it.
