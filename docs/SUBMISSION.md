# SUBMISSION.md

Rule: every answer must match exactly what shipped. Remove anything that was cut before submitting.

## Checklist

- [ ] Public GitHub repo under 10 MB (no `node_modules`, no large media)
- [ ] Live link works in a private window, `/api/health` is green
- [ ] Demo accounts panel and sample letters work on the live link
- [ ] Demo video uploaded to a public Drive folder or Loom, link opens without login
- [ ] Form answers below are 1024 characters or less each (check with a counter)
- [ ] LinkedIn post link (if required; see the end of this file)

## Answer: changes made (draft, max 1024 characters)

Offerprint is the OfferTrust portal. An offer is verified only when the company that issued it
confirms it, and the candidate decides who sees it. Companies register with domain proof (DNS TXT or
a signed authorization letter, admin reviewed) and issue offers by form or CSV with typo and
wrong-person checks and an undo window. Each offer is digitally signed and gets a QR code that opens
a public verify page with no personal data. Candidates upload letters; code checks them against the
issuer record, duplicates, sender domain and scam signs, and sets the status. HR can see another
offer only with field-level, time-limited consent, and every view is logged. Fraud reports go
through evidence rules, a response window, graded sanctions and appeals. A hash-chained audit log
makes every change tamper-evident. Dashboards show salary ranges only for groups of 3 or more.

## Answer: where GenAI is used (draft, max 1024 characters)

Gemini reads uploaded offer letters (PDF or photo) into structured fields with a strict JSON schema,
and the candidate confirms them before checks run. In the same call it lists scam signs such as fee
requests, each with a quote from the letter. It explains check results to candidates in plain
words, using only the computed facts. For platform admins, a case assistant uses read-only function
calls to pull the offer record, upload, field comparison and audit trail, and writes a summary where
every fact cites record IDs that code verifies. Gemini never sets a status or sanction: code and
human reviewers decide. Letters are treated as untrusted input, and text aimed at the AI inside a
document is detected and flagged as a fraud signal. Results are cached by file hash.

## Demo path (rehearse this exact order)

1. Landing: "Check an offer letter". Scan the QR on the genuine demo letter. Verify page: print,
   Verified, no name, no salary. Type a wrong CTC: "No match".
2. Log in as Riya. Upload the scam letter. Fields shown, confirm. Result: print with cut lines,
   receipt with domain mismatch and the fee quote, scam warning.
3. Upload the hidden-instructions letter. Flag "letter contains instructions aimed at AI". Status
   unchanged.
4. Log in as Tara (Nimbus HR). Issue a small CSV batch with one shifted row: flags shown. Fix,
   issue, show the countdown, Undo batch, issue again, Send now.
5. As Tara, request Riya's offers: CTC and status, purpose "CTC match".
6. As Riya, approve Kestrel offer, CTC and status only, 7 days. Show "who saw what".
7. As Tara, open the offer card: only those fields, each with its verification mark.
8. As platform admin, open Aman's case: case assistant summary with checked citations. Show the
   decision form refusing weak-only evidence. Run the audit chain check.
9. As Meera (coordinator), show placed students and the withdrawn-after-accepted alert.

## Demo video script (3 to 4 minutes)

- Hook (15 s): "Every salary negotiation starts with four words: I have an offer. Until now, nobody
  could check them."
- Name and principle (15 s): "Offerprint, your offer's fingerprint. An offer is verified only when
  the company that issued it confirms it. The candidate decides who sees it."
- Workflow (2 min): demo path steps 1, 2, 4, 5 to 7.
- Trust proof (30 s): receipt with proven and strong checks, injection letter, audit chain check.
- Fairness (20 s): case with response, evidence rule, appeal.
- Close (10 s): "Real offers leave a print. Fakes don't."

## Pitch (5 minutes)

1. Problem (40 s): fake letters, inflated claims, fee scams in campus placements.
2. Principle (20 s): issuer is the source of truth, candidate owns sharing.
3. Live demo (2 min 30 s): steps 1, 2, 5 to 7, 8.
4. Why it is trustworthy (40 s): code decides, AI reads and explains, humans judge fraud,
   tamper-evident chain, no public personal data.
5. Why companies join and how it spreads (30 s): protect their name, check claims made to them,
   campus placement cells as the entry point.
6. Close (20 s): limits with next steps, then the closing line.

Q&A answers: docs/EXPLAIN.md sections 3, 6 and 7.

## LinkedIn post (only if the form requires it; your choice to post)

Short, plain draft to edit:

"Built Offerprint at PromptWars 2026: a portal where an offer letter counts as verified only when the
company that issued it confirms it, and candidates decide who sees their salary. Try it: {live link}"
