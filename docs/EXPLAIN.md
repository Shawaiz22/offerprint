# EXPLAIN.md: what Shawaiz should know before the pitch

Read this while the agent builds. Update it if anything changes.

## 1. The problem in one line

A candidate says "I have an offer from Company X for 12 LPA." Today nobody can check that, so fake
letters, inflated salary claims and offer scams (fee and deposit frauds) spread, especially during
campus placements.

## 2. The idea in one line

An offer is verified only when the company that issued it confirms it. The candidate decides who
sees it.

Like a degree certificate: you don't trust the paper, you ask the university. Offerprint is the
"ask the issuer" step for job offers.

## 3. Why would companies join? (likely first question)

- To protect their own name: scammers send fake letters in big company names. Companies already put
  warnings on career pages. Offerprint lets anyone check "did this company really issue this?"
- Every company is both an issuer and a checker. To check claims made to you, you take part. Same
  reason banks share data with CIBIL.
- Salary negotiation already happens. Verification removes the lies, not the negotiation.
- Campus placement cells can make it a rule to recruit on campus. That is the entry point.
- The company only confirms what it issued. Whether salary is shown to another company is the
  candidate's choice. The company shares nothing.

## 4. How it works

1. Company issues the offer (form, CSV or its own PDF). It gets a code, a QR and a digital signature.
2. Candidate uploads the letter they got. Gemini reads it into fields. The candidate confirms them.
3. Code compares with the company's record and runs checks. Status: Verified, Pending Verification,
   Rejected or Expired.
4. Another company's HR asks to see it. The candidate approves only some fields, for some days.
   Every view is logged and the candidate sees it.
5. Anyone can report fraud. A platform admin reviews evidence, hears the accused, decides. Appeals
   are allowed.

## 5. Words to know

- CTC: cost to company, the yearly total. Fixed: guaranteed salary. Variable: bonus that depends on
  performance. CTC should equal fixed + variable (+ other listed parts).
- LPA: lakhs per annum. 12 LPA = Rs 12,00,000 a year.
- CIN: Corporate Identification Number from the Ministry of Corporate Affairs (MCA). LLPIN for LLPs.
  GSTIN for GST-registered businesses.
- DNS TXT record: a small text entry in a domain's settings. Only whoever controls the domain (IT
  team) can add it. Google uses the same trick to verify site owners.
- MX record: tells the world which mail server receives email for a domain. No MX means the domain
  cannot receive email.
- Ed25519: a modern digital signature method. Change one number in a signed offer and the signature
  no longer matches.
- Hash: a fixed-length fingerprint of data. SHA-256 is the one we use.
- k-anonymity: only show a group statistic when the group has at least k people (we use 3), so no
  single person can be identified.
- DPDP Act 2023: India's data protection law. Gives people a right to have their data erased.

## 6. Trust and security answers

Why not blockchain?
"Salaries can't go on a public chain, and users shouldn't need a wallet. We sign every offer and
keep a tamper-evident audit chain: each entry includes the previous entry's hash, so any edit breaks
the chain at that point, and our admin check shows exactly where. Same tamper-evidence, no privacy
risk. Next step is anchoring the daily chain hash on a public chain."

How do you detect fake letters?
Checks by strength. Proven: code not found, fields don't match the issuer record, signature
invalid, company rejected it. Strong: same file from another account, sender domain doesn't match
the company, free email sender, instructions aimed at AI inside the document. Weak (only hints):
AI-spotted scam language, salary far from the verified range.

How sure are you when you call something fraud?
"The system never calls anything fraud. Code proves what doesn't match. Only a person decides
what's fraud, after hearing both sides. When unsure, it says needs review, never fake."

What if two letters look the same?
Look doesn't matter. Each offer has its own code and belongs to one candidate's email. 50 identical
campus letters are 50 different offers.

What if a company makes a mistake (wrong email, swapped rows)?
Review screen, CSV checks (typos, duplicates, name vs email, outliers), an undo window before any
email goes out (5 to 60 minutes, default 10), and the candidate's "Not me" and "Details look wrong"
buttons. Mistakes are withdrawn with a reason, never erased.

Can a company abuse withdrawal?
Every withdrawal needs a reason, the candidate is told, it stays in the audit chain, can be
disputed, and admins see each company's withdrawal rate.

What if a junior employee registers as the company admin?
A work email proves employment, not authority. The company stays unverified until the person shows
proof of authority: a DNS TXT record or an authorization letter signed by a director. Disputes are
settled by DNS control.

What if the company never responds?
The offer stays Pending, never Rejected for silence. Reminders go out and the candidate sees
"requested 5 days ago, 2 reminders sent". A company that falsely denies a real offer can itself be
reported.

What if a candidate uploads a letter from a company not on Offerprint?
Checks still run. The request waits under the company's domain and the candidate can invite the HR.
It reaches the company when it registers and gets verified.

Prompt injection?
"A fake letter can try to talk to our AI. It won't work, because AI never decides. And trying is
itself flagged as a strong signal." Demo letter 3 shows it.

Privacy?
HR learns nothing without consent, not even whether an offer exists. Field-level consent with
expiry, revoke any time, every view logged. Documents encrypted and only served after login checks.
The public verify page shows no name and no salary, and the CTC check only says Match or No match.
Account deletion anonymizes offers so stats still work, and the audit chain holds only IDs.

Blacklisting fairness?
"We restrict access to trust features, not people's careers." Freeze during review, response window,
evidence rules (weak signals alone never allow a sanction), time-bound suspensions, yearly review of
blacklists, appeals to a different admin. Company is accountable for its staff by default, unless it
reported the person itself.

Why does the HR restriction follow them to a new company?
It is linked to a phone number hash, not the work email. A new company only sees "can't issue or
verify offers until {date}", never the case details.

## 7. Honest limits (always add "next step is ...")

- Phone numbers are not SMS-verified yet (India needs DLT registration). Next step: SMS OTP.
- One platform signing key today. Next step: per-company keys.
- CIN is checked by an admin on the MCA site. Next step: an MCA data API.
- Agencies issue only in their own name today. Next step: client authorization.
- Matching relies on email domains. A company using only a free email can't be verified, by design.
- Accuracy numbers: we can't claim a detection rate without real data. We designed it to fail safe.

## 8. What the database stores (be ready to say it simply)

Organizations and their domains, members and permissions, offers (issued or uploaded), uploads with
their checks, verification requests, consent requests and grants, share links, view logs, cases,
evidence, sanctions, notifications, and the audit chain. Documents are stored encrypted. Salaries
are only in offers, never in the audit chain.

## 9. Where AI is used

Reading letters (PDF or photo) into fields, spotting scam language and instructions aimed at AI,
explaining results in plain words, and summarizing fraud cases with cited evidence through read-only
tool calls. Code makes every decision.
