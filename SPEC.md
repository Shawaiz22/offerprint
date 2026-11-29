# SPEC.md: Offerprint product rules

This is the single source of truth for behavior. Statuses and module names from the problem
statement are used exactly as written.

## 1. Principle and words we use

- Principle: an offer is verified only when the company that issued it confirms it. The candidate
  decides who sees it.
- Pitch line: "Code proves what doesn't match. Only a person decides what's fraud, after hearing
  both sides."
- Organization: a company, a recruitment agency or an institution (college). Has a primary domain.
- Member: a person who acts for an organization (HR, admin, coordinator).
- Offer: one offer to one person. Personal and private.
- Submission: one letter a candidate uploaded for checking.
- Print: the visual fingerprint shown for each offer (DESIGN.md). Receipt: the list of checks.
- Case: a fraud report under review.

## 2. Statuses (exact names from the statement)

- Offer status: `Offered`, `Accepted`, `Declined`, `Withdrawn`, `Joined`
- Verification status: `Verified`, `Pending Verification`, `Rejected`, `Expired`

Do not add new statuses. Extra meaning goes in a reason field (for example Withdrawn with reason
"Issued in error") or in a separate record (disputes, cases).

## 3. Accounts, organizations and permissions

### 3.1 Account kinds

- `candidate`: signs up with a personal email (warned if work or college email, never blocked).
- `staff`: signs up with a work email. Acts only through an active membership.
- `platform_admin`: created only by the seed script from env. No signup UI.

A user has at most one active membership at a time.

### 3.2 Organization types

- `company`: issues and verifies its own offers.
- `agency`: behaves like a company in its own name. Acting for client companies is a next step.
- `institution`: a college. Its members are placement coordinators. It does not issue offers.

### 3.3 Membership roles and permissions

Roles: `owner` (first verified admin), `admin`, `member`.
Permissions are stored on the membership:

| Permission | What it allows |
|---|---|
| `issue_offers` | Issue single offers and CSV batches, withdraw, mark Joined |
| `verify_offers` | Work the verification queue: confirm or reject candidate submissions |
| `check_candidates` | Send consent requests, open share links, view consented data |
| `manage_team` | Approve join requests, set member permissions, remove members |
| `manage_org` | Edit free fields, send change requests, set the undo window |
| `manage_admins` | Invite admins and set their permissions (owner can grant this) |
| `view_placements` | Institution only: coordinator dashboard |

- The owner always has every permission for its org type and can transfer ownership.
- An admin has what the owner granted. Only someone with `manage_admins` can create admins.
- Members of an unverified or suspended org have no effective permissions.
- A member with an active freeze, suspension or blacklist sanction has no trust permissions
  (`issue_offers`, `verify_offers`, `check_candidates`) whatever the membership says.

### 3.4 Permission matrix (who can do what)

| Action | Public | Candidate | Member (with permission) | Org admin / owner | Coordinator | Platform admin |
|---|---|---|---|---|---|---|
| Check a letter on the verify page | Yes | Yes | Yes | Yes | Yes | Yes |
| Upload a letter for checking | | Yes | | | | |
| See own offers, change own offer status | | Yes | | | | |
| Manage consent, share links, see who viewed | | Yes | | | | |
| Add or remove own extra emails | | Yes | | | | |
| Issue offers (single, CSV) | | | `issue_offers` | Yes | | |
| Withdraw an offer, mark Joined | | | `issue_offers` | Yes | | |
| Confirm or reject submissions in queue | | | `verify_offers` | Yes | | |
| Request and view consented candidate data | | | `check_candidates` | Yes | | |
| Approve join requests, set permissions | | | `manage_team` | Yes | | |
| Edit org free fields, change requests, undo window | | | `manage_org` | Yes | | |
| Invite admins | | | `manage_admins` | Owner | | |
| See all offers of own org | | | Yes (read) | Yes | | |
| Answer "acted alone or authorized" on HR cases | | | | Yes | | |
| See placement dashboard of own institution | | | | | `view_placements` | |
| Report fraud, answer a case against self, appeal | | Yes | Yes | Yes | Yes | |
| Approve orgs, change requests, takeovers | | | | | | Yes |
| Decide cases, sanctions, appeals | | | | | | Yes |
| Run audit chain check, see platform dashboards | | | | | | Yes |
| Use the case assistant (AI tool calling) | | | | | | Yes |

## 4. Registration flows

### 4.1 Common rules

- Email and password login (Better Auth). Email ownership is proven by a 6-digit OTP at signup.
  Password reset also uses an OTP.
- No account is created until the OTP is correct. Until then only a pending signup exists
  (hashed OTP, 10 minute expiry, max 5 attempts, resend after 60 seconds). On expiry it is deleted
  and nothing is reserved.
- Before OTP succeeds, messages are generic and say nothing about the domain or existing accounts.
- Phone number is required for every account (stored, plus an HMAC hash for sanction matching).
  SMS verification is a next step (see section 14).
- Email domains are classified by `src/lib/domains/classify-email-domain.ts`:
  `free` (free-email-domains list), `disposable` (disposable list), `typo` (common misspellings like
  gmial.com), `work` (anything else that has MX records). Registrable domain via `tldts`.

### 4.2 Form A: candidates and hiring staff (one form)

Choice at the top: "I'm looking at offers" (candidate) or "I hire for a company" (staff).

Candidate:
- Any non-disposable email. If the domain is a known org domain or looks like a college domain
  (`.ac.in`, `.edu`, `.edu.in`), show a warning: "You may lose this inbox when you leave. Use a
  personal email to log in, and add this one later as an extra email." Never block.
- After OTP: account created. Any offers already issued to this email link automatically.

Staff:
- Free, disposable and typo domains are rejected with a plain reason.
- Domain must have MX records.
- After OTP the account is created, then by domain:

| Domain state | Result | Message after OTP |
|---|---|---|
| Verified org | Join request (membership `pending`) to that org | "Request sent to {Org}'s admin. You'll get access once approved." |
| Org exists, not yet verified | Join request waits | "{Org} is still being verified. Your request reaches its admin once it's approved." |
| No org for the domain | Account with no org | "Nobody from {domain} has registered yet. Ask your company admin to register, or register your company yourself." with a link to Form B |

- If the domain has open verification requests from candidates, show a count only: "1 verification
  request is waiting for {domain}." Never details.
- The staff member sees status in-app. Email is sent only when something changes (approved,
  rejected, org verified).

### 4.3 Form B: register an organization (separate page)

Fields: name, work email, password, phone, designation, organization type (company, agency,
institution).

1. Email checks: free, disposable and typo domains rejected. MX record required.
2. If a verified org already owns the domain: stop. "{Org} is already on Offerprint. Ask your
   company admin to add you." Offer Form A.
3. If the same email already has an account: "An account with this email exists. Log in."
4. OTP. On success create the account, an org with status `pending` (if none exists for the domain)
   and an org claim (`kind: new_org`). Multiple pending claims for the same unverified domain are
   allowed. The first one approved wins. Others are rejected automatically with a notice.
5. Claimant lands on "Prove you can act for {domain}". Fields:
   - Legal name, CIN or LLPIN (or GSTIN for firms that are not companies), registered address
   - Website, which must be on the same registrable domain as the email
   - Proof of authority, one of:
     - DNS TXT record `offerprint-verify={token}` at `_offerprint.{domain}` with a "Check DNS" button
     - Authorization letter on letterhead, signed by a director, naming this person (template
       downloadable as a PDF)
6. Claim moves to `submitted`. Platform admin reviews with a checklist (name matches the MCA record
   for the CIN, website on domain, letter names the claimant, signatory looks valid). Outcomes:
   approve, reject with reason, or "Ask for more info" (status `needs_info`, email tells them to log
   in). Documents are never collected over email.
7. On approval: org `verified`, claimant becomes `owner`, other pending claims rejected, waiting join
   requests reach the owner, waiting verification requests appear in the org queue. Email + in-app.
8. Pending claims expire after 14 days without proof (daily job).

Approval rule: DNS TXT alone is enough. Otherwise CIN (or LLPIN/GSTIN) plus authorization letter.
For demo safety, the admin can approve on the documents. DNS is shown as the stronger badge
"Domain verified by DNS".

### 4.4 Inside an organization

- Join requests: owner, or admins with `manage_team`, approve and pick permissions, or reject.
- Invite admins: needs `manage_admins`. Invitee must have an email on the org domain, confirm by
  OTP, accept the invite. No platform review. The inviter is accountable (logged).
- Recommend at least two admins (banner on the team page when only one exists).
- Member leaves or is removed: access ends at once. Records they created stay valid because the org
  stands behind them.
- No active admin (left, suspended): the org stays verified, members keep current permissions, the
  team page shows "No active admin". Anyone with a domain email can file a takeover claim.
- Takeover claim (`kind: takeover`): needs DNS TXT or an authorization letter. Platform admin
  decides. On approval the old owner is removed and the claimant becomes owner.

### 4.5 Organization details and change requests

- Locked after approval: legal name, CIN/LLPIN/GSTIN, primary domain. Lock icon, "Verified" label,
  "Request change" link.
- Change request: new value, reason (required), proof (required). Field shows "Change pending" with
  view and cancel. Old values stay active until approval. Admin sees old vs new, proof viewer,
  checklist, and approves, rejects (reason) or asks for more info.
- On approval the new value applies. Offers keep the issuer name they were issued under.
- Free fields (logo, address, phone, description, undo window) change directly with `manage_org`.
- Adding a second domain needs DNS TXT proof for that domain.
- Every change is in the audit chain (old value, new value, requester, approver).

### 4.6 Institutions and coordinators

- Institutions register through Form B with type `institution` and their domain.
- Coordinators join through Form A (staff) with a college email. The institution admin approves
  and grants `view_placements`.
- Students are linked to an institution when they add a verified email on its domain. At that
  moment they see: "Your college placement cell can see your offer status and company, not your
  salary." The link can be removed by removing the email.

## 5. Offers issued by a company

### 5.1 Ways to issue

- Single offer form.
- CSV bulk issue (max 200 rows). Columns: `candidate_name, candidate_email, role, location,
  annual_ctc, annual_fixed, annual_variable, offer_date, joining_date, expires_on`. A sample CSV is
  downloadable from the page.
- Optional: attach the company's own PDF letter for an offer. Its SHA-256 is stored. A candidate
  uploading the same file is an instant match.
- Offerprint can also generate the letter PDF (pdf-lib) with the offer code and a QR code.

### 5.2 Checks before issuing

Single form review screen shows name, email, role and CTC together.
CSV preview flags per row (from `src/lib/offers/validate-batch.ts`):
- missing or invalid fields, duplicate emails in the batch
- typo domains (gmial.com and similar)
- CTC not equal to fixed + variable
- name vs email mismatch: no name token of 3+ letters appears in the email local part, and initials
  don't match either. Message: "Email may not belong to this person"
- outlier CTC: more than 2x or less than 0.5x the batch median for the same role
Flagged rows must be fixed or ticked "I've checked this". Final confirm: "Issue 40 offers to 40
people?"

### 5.3 Undo window and sending

- On confirm, offers are created with `sendAfter = now + org.undoWindowMinutes` (default 10,
  allowed 5 to 60, validated on the server, set in org settings with `manage_org`, logged).
- Candidates cannot see an offer until `sendAfter` passes (checked in queries).
- The batch page shows "Sending in 9:42" with Undo batch and Send now.
- Undo before sending: the batch becomes `undone`, its offers are soft deleted, audit entry written.
- Sending: QStash delayed message calls `/api/jobs/send-batch` (signature verified). The handler
  re-checks status, so an undone batch never sends. The same `processDueBatches()` also runs from the
  daily cron and when an HR dashboard renders, so sending still happens if QStash is down.
- Email to candidate: company name and a link only, never salary or details.
  - No account: "{Company} issued you an offer on Offerprint. Sign up with this email to view it."
  - Account exists: "You have a new offer from {Company}. Log in to view it." Plus in-app.

### 5.4 Linking to the candidate

- Offers link by email. Any verified email on a candidate account (primary or extra) links.
- One email belongs to one account.
- When a candidate opens a new offer they see "Issued to: {name}" with "This is me" and "Not me".
  "Not me" notifies the company at once and flags the offer. The company withdraws it with reason
  "Issued in error" and can reissue.
- "Details look wrong" (name right, numbers wrong) opens a dispute to the company first.

### 5.5 Signature, code and token

- Each offer gets a readable code (`OP-2026-000042`) and a random verify token (22 chars base64url).
- The platform signs the canonical offer payload with Ed25519 (`OFFERPRINT_SIGNING_PRIVATE_KEY`)
  after an authenticated member with `issue_offers` issues it. Payload: version, code, org id, org
  domain, candidate name, role, annual CTC, fixed, variable, offer date, joining date, expiry.
- Per-org keys are a next step. Say so honestly.

### 5.6 Who changes the offer status

| Status change | Who | Rule |
|---|---|---|
| Offered to Accepted or Declined | Candidate | Only while not expired |
| Any to Withdrawn | Company (`issue_offers`) | Reason required. If the offer was Accepted, the linked institution's coordinators are notified |
| Accepted to Joined | Company marks | Candidate confirms or disputes. Shown as "Joined, waiting for candidate" until confirmed |
| Undo of a mistaken change | Nobody edits history | A dispute goes to the other side, then to a platform admin |

The other side is always notified. Disputes are records, not statuses.

## 6. Candidate uploads and verification

### 6.1 Flow

1. Candidate uploads a PDF or image (max 2 MB, magic bytes checked). Stored encrypted.
2. Same file already uploaded by this candidate: "Already uploaded" with a link. Stop.
3. Gemini extracts fields and red flags in one call (docs/AI.md). Text layer scanned for injection.
4. Candidate sees the extracted fields and can correct misreads before checks run. Corrections are
   kept next to the original extraction.
5. Code runs all checks and computes the status.
6. Gemini writes a plain explanation from the computed checks only.
7. Result: offer card with print and receipt.

### 6.2 Linking to an issuer

The issuer is found by registrable domain, never by name. Order: sender email domain, then website
on the letterhead, then an HR email the candidate types in. Name and domain are compared with
verified orgs.

| Situation | Status | What happens |
|---|---|---|
| Matches an issued offer for this candidate, all proven checks pass | Verified | Linked to the issued offer |
| Domain has no org | Pending Verification ("Issuer not on Offerprint") | Request waits under the domain. Candidate can enter the HR email to send an invite |
| Org exists but unverified | Pending Verification ("Company verification in progress") | Request hidden from the org until it is verified |
| Org verified, no issued match | Pending Verification | Request appears in the org queue. Reminders after 3 days, max 3. Shown as "Requested 5 days ago, 2 reminders sent" |
| Org verified, nobody active with `verify_offers` | Pending Verification ("Company not responding") | Reminders continue. Takeover path exists |
| Only an unaffiliated staff account exists for the domain | Pending Verification | That person sees a count nudge only |
| Proven mismatch with the issuer record, or the org rejects | Rejected | Reason shown. Candidate can dispute with evidence |
| Offer status Offered and past expiry | Expired | Daily job |

Uploading for verification is consent to show that letter only to the org named in it.
When the org confirms a pending submission, it becomes Verified and the platform signs it as an
issued offer of that org (the org adopts it).

### 6.3 Checks (all computed in `src/lib/checks/**`)

| Code | Strength | Meaning |
|---|---|---|
| `OFFER_CODE_FOUND` | proven | The Offerprint code on the letter exists for that org |
| `FIELDS_MATCH_ISSUER` | proven | Each field equals the issued record (names normalized, numbers and dates exact) |
| `SIGNATURE_VALID` | proven | Ed25519 signature over the issued record is valid |
| `ISSUER_REJECTED` | proven | The org rejected this submission |
| `FILE_SEEN_ON_OTHER_ACCOUNT` | strong | Same SHA-256 uploaded by a different account |
| `FINGERPRINT_SEEN_ON_OTHER_ACCOUNT` | strong | Same normalized candidate name + domain + role + CTC + offer date on another account |
| `CODE_CLAIMED_BY_OTHER_CANDIDATE` | strong | The code belongs to an offer issued to someone else |
| `DOMAIN_MISMATCH` | strong | Letter names a verified org but uses a different domain (example: "Nimbus Ledger" from `nimbusledger-careers.example`) |
| `FREE_EMAIL_SENDER` | strong | Sender uses a free or disposable email domain |
| `ISSUER_UNVERIFIED_OR_SUSPENDED` | strong | Org is not verified, or is suspended, or the domain is blocklisted |
| `CTC_SUM_MISMATCH` | strong | Fixed + variable does not equal CTC on the letter |
| `AI_INSTRUCTIONS_IN_DOCUMENT` | strong | Text aimed at AI found in the document |
| `SCAM_LANGUAGE` | weak (AI) | Gemini red flags such as fee requests or pressure. Shown as a suggestion |
| `CTC_OUTLIER` | weak | Far outside verified offers for that role (needs 5+ data points) |

Per field results: `verified` (matches issuer record), `mismatch`, `unverified` (claimed by
candidate, no issuer record). If extraction and issuer differ, show Mismatch. Never auto-correct.

Status function (`computeVerificationStatus`, pure, tested):
1. Offer status Offered and expiry passed: Expired.
2. Issuer rejected, or any proven check failed: Rejected.
3. Issuer record matched and all proven checks passed: Verified.
4. Otherwise: Pending Verification.

Re-upload by the same account is not a signal.

### 6.4 Scam warning

If `SCAM_LANGUAGE` has `upfront_payment`, or `DOMAIN_MISMATCH` or `FREE_EMAIL_SENDER` fires, show a
calm warning box to the candidate: "This letter has signs of a recruitment scam. Never pay any fee
for a job offer. Check with the company through its official website." The candidate is treated as
a possible victim, not a suspect.

### 6.5 Automatic cases

The system opens a case (cannot decide it) when a proven failure comes with a strong signal:
- duplicate or code misuse signals: target is the uploader (candidate)
- fake issuer signals (domain mismatch, free email sender, code not found): target is the sending
  domain (`target_domain`), candidate treated as victim

## 7. Consent and sharing

### 7.1 Fields a candidate can share

`company`, `role`, `location`, `annual_ctc`, `annual_fixed`, `annual_variable`, `offer_status`,
`verification_status`, `offer_date`, `joining_date`. Minimal share = `verification_status` only.

### 7.2 HR requests access

1. Member with `check_candidates` enters the candidate email, picks fields and a purpose
   (max 200 chars).
2. Response is always "Request sent", whether or not the account exists.
3. If no account exists, the request waits on the email until it expires (7 days).
4. Candidate sees the request, picks which offers and which fields, and an expiry (default 7 days,
   max 30), or declines.
5. Requester sees an offer card per approved offer: approved fields only, verification status per
   field, the print and the receipt.
6. Every view writes a `data_access_log` row. Candidate sees "Nimbus Ledger HR viewed your CTC on
   29 Nov". Candidate can revoke at any time.
7. Declined: requester sees "Declined". Nothing else.
8. Without consent the requester learns nothing, not even whether an offer exists.

### 7.3 Share link (candidate starts)

Candidate picks one offer, fields and expiry. The link opens only for a logged-in member of a
verified org with `check_candidates`. Token stored hashed. Revocable. Views logged.

### 7.4 Coordinators

Coordinators see linked students' offer status and company (notice given at linking, section 4.6).
CTC only as aggregates with at least 3 offers.

## 8. Public verify page

- `/verify/[token]` from the QR code, no login.
- Shows: issuer name, "Verified company" badge, issue date, verification status, print. If the
  issuer is suspended: "Issuer suspended". No candidate name, no salary.
- "Enter the CTC shown on the letter" returns only Match or No match. Rate limited tightly
  (5 per 10 minutes per IP and per token).
- Lookup by readable code also needs the candidate email (form on the landing page). A code alone
  shows nothing.
- Public key published at `/.well-known/offerprint-public-key` so anyone can check signatures.

## 9. Fraud reports, cases, sanctions, appeals

### 9.1 Principle

Restrict access to trust features, not people's careers. Every restriction has a reason, evidence,
an end date or review date, and an appeal.

### 9.2 Flow

1. Report: any logged-in user. Target: candidate, staff member, organization or domain. Linked
   offer optional. Description (max 2000), evidence uploads (max 3 files).
2. System cases open automatically (section 6.5).
3. Platform admin may freeze the target's trust actions during review (sanction level `freeze`).
4. The accused is notified and can respond with evidence within 7 days.
5. For a staff member: the org admin is asked "Acted alone" or "Authorized by the company".
6. Decision by a platform admin only: Dismissed, Warning, Suspension (end date) or Blacklist
   (review date one year out). Needs a written reason and at least one piece of evidence rated
   proven or strong. Weak signals alone never allow a sanction.
7. Appeal within 14 days. Decided by a different platform admin when more than one exists.
   Upheld or Reinstated.
8. Every step goes into the audit chain.

### 9.3 Who is responsible

| What happened | Sanctioned |
|---|---|
| Company instructed it | Organization. Staff member gets a warning at most |
| Staff acted alone, company reported it first (self-report) | Staff member only. Org record stays clean |
| Staff acted alone, company ignored clear signs | Staff member, plus a warning on the org |
| Cannot tell | Both stay frozen until evidence decides |

### 9.4 Effects

| Target | Effect |
|---|---|
| Candidate | Cannot upload or share. Existing shares revoked. The forged submission stays Rejected. Genuine issued offers remain |
| Staff member | Cannot issue, verify or check candidates. Linked to the phone hash, so it follows them to a new org. Their org admin is notified. A new org sees only "Can't issue or verify offers until {date}" |
| Organization | Cannot issue or verify. All members frozen. Offers it verified inside the fraud period go back to Pending Verification with reason "Issuer suspended", candidates notified. Verify page shows "Issuer suspended" |
| Domain (not on platform) | Blocklisted: future letters from it get the strong signal |

Warnings restrict nothing. Suspensions end on their own. Blacklists are reviewed yearly.

## 10. Transparency dashboard

Never shows names or individual salaries. Aggregates need at least 3 offers (`K_ANONYMITY_MIN`).

- Candidates (`/insights`, login required): verified offers by company and role with count, CTC
  range and median. Compare my offers: side by side, each placed against the verified range.
- Coordinators: own institution's students, placed or not, company, offer status. CTC aggregates.
  Withdrawn-after-accepted alerts.
- Org admins: own offers by status, acceptance rate, queue age.
- Platform admin: queues (claims, change requests, takeovers, cases, appeals), verified offers over
  time, CTC by role, acceptance and withdrawal rates per org, audit chain check.

## 11. Notifications

In-app for everything. Email for items marked (E). Emails never contain salary or offer details.

- Candidate: offer issued to you (E), upload checked, company confirmed or rejected your submission
  (E), consent request (E), someone viewed your data, share link opened, offer withdrawn (E),
  marked Joined (confirm), case opened about you (E), decision (E), appeal result (E), offer
  expiring in 3 days, account deletion scheduled (E).
- Staff: join request approved or rejected (E), org verified (E), consent approved or declined,
  dispute raised on your offer, case response needed (E).
- Org admin: new join request, claim approved, needs info or rejected (E), change request decided
  (E), "acted alone or authorized?" (E), takeover claim filed for your domain (E), queue items
  older than 3 days.
- Platform admin: new claim, change request, auto case opened, appeal filed.
- Coordinator: student offer withdrawn after acceptance.

## 12. Scheduled jobs

- Daily cron (`/api/cron/daily`, `CRON_SECRET`): expire offers, send verification reminders,
  expire pending claims, run due account deletions, process due batches, mark lapsed consents and
  share links (also checked on read), close sanctions past their end date (also checked on read).
- QStash: delayed batch send.

## 13. Account deletion (DPDP Act right to erasure)

- Candidate requests deletion: scheduled 7 days out, can cancel.
- On execution: documents deleted, emails removed, name replaced with "Deleted user", shares and
  consents revoked. Offers stay in anonymized form (no name, email or user link) so org records and
  aggregate stats still work.
- The audit chain stores only IDs, never personal data, so deletion never breaks it.
- If an active sanction exists, only the phone hash stays in the sanction row until it ends.

## 14. Out of scope today (say "next step is ...")

- SMS verification of phone numbers (India needs DLT registration)
- Per-org signing keys and HR software API integration for issuing
- Agencies acting for client companies
- Anchoring the daily audit chain hash on a public blockchain
- Automatic CIN check against MCA (needs an API; admin checks manually today)
- Second factor for admins

## 15. Constants (`src/lib/constants.ts`)

`K_ANONYMITY_MIN = 3`, `MAX_UPLOAD_BYTES = 2_097_152`, `UNDO_WINDOW_DEFAULT_MIN = 10`,
`UNDO_WINDOW_MIN = 5`, `UNDO_WINDOW_MAX = 60`, `CONSENT_DEFAULT_DAYS = 7`, `CONSENT_MAX_DAYS = 30`,
`RESPONSE_WINDOW_DAYS = 7`, `APPEAL_WINDOW_DAYS = 14`, `CLAIM_EXPIRY_DAYS = 14`,
`DELETION_GRACE_DAYS = 7`, `REMINDER_AFTER_DAYS = 3`, `MAX_REMINDERS = 3`, `MAX_CSV_ROWS = 200`,
`OTP_TTL_MIN = 10`, `OTP_MAX_ATTEMPTS = 5`, `OTP_RESEND_SECONDS = 60`, `CTC_OUTLIER_MIN_POINTS = 5`,
`MAX_AI_TOOL_ROUNDS = 5`, `PAGE_SIZE = 20`.
