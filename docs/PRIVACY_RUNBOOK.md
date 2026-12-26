# Privacy runbook: breaches, requests and closing an account

One page for the person who is Kopi Labs' data protection officer (today: Muhammad Harif). It backs up the promises in `public/privacy.html`; if you change one, change the other. Not legal advice.

## 1. If you think personal data was exposed (breach)

Treat it as a breach if customer or team data may have been seen, copied, lost or changed by someone who should not have it (a leaked key, a wrong permission, a lost laptop, a bug that showed one business another's data, a link sent to the wrong person).

1. **Stop it now (same hour).** Rotate the exposed key or password (Supabase service role key and the bot's tokens are the big ones), switch off the link or feature, sign out sessions. Do not delete logs.
2. **Write it down straight away:** what happened, when it started and ended, which businesses and roughly how many people, what kind of data (names, phones, chats, invoices, files), how it was found. Keep it in a dated note in this repo's private notes, not in a public issue.
3. **Decide if it is notifiable within 3 days.** The PDPC treats a breach as notifiable if it causes, or is likely to cause, significant harm to people (for example financial details, children's data, health details, or the data of 500 or more people). When unsure, treat it as notifiable. *Verify the current thresholds at pdpc.gov.sg before relying on this page.*
4. **Tell the affected businesses without undue delay**, in plain words: what happened, what data, what we have done, what they should do. We are their data intermediary, so they decide about telling their customers; we help.
5. **Tell the PDPC** (through its online breach notification form) **within 3 calendar days of deciding it is notifiable**, if the law applies to you as the organisation, or give the businesses what they need to do so.
6. **Fix and learn:** find the cause, fix it, add a test (the SQL tests in `supabase/tests/` are the place), and record what changed.

Useful facts when investigating: `audit_log` records who changed which record and which fields (never values, and never reads); Supabase logs show database and sign-in activity; Vercel logs show website requests.

## 2. When someone asks for their data, a correction, or to be erased

1. **Who answers:** the business first. If a person emails us, reply within 3 working days, tell them we will pass it to the business (give them the business's name if they know it), and forward it to the business's owner. Do not release data to someone you cannot identify (ask them to confirm the phone number or booking they hold).
2. **We aim to answer within 30 days.** If the business cannot, we can do it for them on their written instruction.
3. **Copy of their data:** the business owner or admin opens the customer page > **Personal data > Download their data**. Send it to the person by a safe route.
4. **Correct it:** edit the customer record.
5. **Erase:** customer page > **Delete customer** (owner or admin; type the name). Invoices and payments stay (kept 5 years for accounts) without the link to the customer, and their private links stop working. Not possible while a lesson is coming up: cancel those first.
6. **Withdraw marketing consent:** untick "Happy to receive promotions and news" on the customer page.
7. Note the date and what was done.

## 3. When a business stops using Kopi Labs (done within 90 days)

1. Agree the end date in writing.
2. Give the owner what they need: customers CSV (Customers > export), and a data download for any customer who asks. Invoices and receipts stay available to them as PDFs.
3. After the end date, delete the business's data: erase its customers (Delete customer), then remove the workspace and its files from storage (the `contact-files`, `payment-proofs` and `business-logos` buckets). Keep only what the law requires, and say so to the business.
4. Record the date it was done. Backups expire on the provider's schedule.

## 4. Keep these true (review every 6 months)

- The list of services in the privacy notice matches what we use (Supabase, Vercel, Telegram). Add any new tool to the notice before using it with customer data.
- Supabase and Vercel data processing terms are signed (go-live item 24).
- The data protection officer's name and email in the notice still work.
- When Kopi Labs becomes a company, update the notice, the terms and this runbook.
