# Go-live checklist

What must be true before the first paying customers, checked against the live database (`kopi-hub-prod`, Singapore) on 22 Dec 2026. Update the status as items close.
Status: **Done** (verified), **Open** (needs doing), **Decide** (needs a decision first). "Who" is who can act on it.

## 1. Must do before real customers

| # | Item | Status | Who | Notes |
|---|---|---|---|---|
| 1 | Permanent web address | Open | Rif | Today the site is `kopilabs-website.vercel.app`. Choose the domain, add it in Vercel, check email and links on it. |
| 2 | Set `PUBLIC_BASE_URL` to the permanent address | Open (after 1) | Rif / Claude | Customer invoice and receipt links start with this address. Set it before any link is sent, so old links never change. Vercel environment variable. |
| 3 | Publish the privacy notice | **Written (PR pending)** | Rif | Real text is in `public/privacy.html`: sole founder wording, Muhammad Harif as data protection officer, retention (accounts 5 years, 90 days after a business leaves). Goes live when the PR is merged. Update it when Kopi Labs is registered. Lawyer review still recommended. |
| 4 | Publish terms of use | Open | Rif | `public/terms.html` is a placeholder. Needs the company details and the plan terms (Kopi-O / Kopi / Kopi Gao). |
| 5 | Supabase Pro plan, with a signed data processing agreement | Open | Rif | Agreed to buy once there are real customers (daily backups, support, more headroom). Free plan has no managed backups worth relying on. |
| 6 | Confirm backups restore | Open (after 5) | Claude | Do one test restore into a scratch project and write down how long it took. |
| 7 | Turn on leaked-password protection | Open (after 5) | Rif | Supabase Auth setting; flagged by the security advisor. Needs the Pro plan. |
| 8 | Delete or fully export one person's data on request | **Built; live after merge and push** | Rif | Customer page > Personal data > Download their data; Delete customer erases every copy (invoices and payments stay by design, their private links are switched off). The privacy notice can now say people can ask the business or us. |
| 9 | Data retention rule | **Decided** | Rif | Customer records: kept while the business keeps them, erase on request; chat messages with the team: up to 12 months after the chat ends (daily clean-up, #55); invoices and payments 5 years; a business that leaves gets its data and the rest is deleted within 90 days (manual, steps in `docs/PRIVACY_RUNBOOK.md`). No other automatic clean-up yet. |
| 10 | Rate limiting on the public booking page | **Done (live after merge and push)** | Claude | Per visitor 5 per 10 minutes (website) plus database caps per phone number (8 upcoming, 5 an hour) and per business (60 an hour). Remaining idea: phone or email verification (costs SMS or email sending). |
| 11 | The bot adds the receipt link to its payment thank-you | Open | Darell | Function `bot_receipt_link` is live (docs/BOT_CONTRACT.md 8b step 7). |
| 12 | Send to customer's chat button on live (`INVOICE_SEND=1`) | Open | Rif | Hidden on live until the bot is ready to deliver queued invoices (`bot_due_invoice_messages`). |
| 21 | Written breach plan | **Done** | Rif | `docs/PRIVACY_RUNBOOK.md` section 1. |
| 22 | Name a data protection officer and publish their contact | **Done (in notice)** | Rif | Muhammad Harif, with the company email kopilabs23@gmail.com in the privacy notice. Optional: register with the PDPC. Move to an address on your own domain once you have one. |
| 23 | Customer contract with a data processing clause | Open | Rif | Each business must agree in writing that Kopi Labs handles customer data for it (data intermediary), tells it about breaches without undue delay, deletes or returns data when it leaves, and that the business is responsible for its own consent and notice to its customers. Put it in the terms (item 4). |
| 24 | Signed provider agreements for data sent abroad | Open | Rif | Supabase and Vercel offer standard data processing terms to sign online; needed for the "comparable protection" statement. Part of item 5. |
| 25 | Register the company and update the notice and terms | Open | Rif | The notice says Kopi Labs is not yet a registered company. Add the name, number and address when that changes. |

## 2. Should do soon after launch

| # | Item | Status | Who | Notes |
|---|---|---|---|---|
| 13 | Logged access for Kopi Labs staff | Open | Claude | Super-admin view and a record of who looked at which business. Not built. The audit log records changes, not reads. |
| 14 | Read access in the audit log | Decide | Rif | Reading customer data is not logged. Decide if staff reads need logging (PDPA does not require it, some customers ask). |
| 15 | Hide `search_path` on 12 internal trigger functions | **Done (live after merge and push)** | Claude | Pinned, and trigger helpers closed to the API. `team_invite_preview` stays open to visitors on purpose (join page). |
| 16 | Error monitoring and an alert when the 5-minute jobs fail | **Built; needs you for the email alert** | Rif | `/api/status` goes to 503 when a job is missing, off, failed or stalled, or the bot stops answering. Create the free uptime monitor (steps in `docs/MONITORING.md`). Live right now: the bot's address is not stored, so the bot's timer jobs do nothing (shows as a warning). Darell to confirm when the bot is hosted. |
| 17 | Staff sign-in protection (two-step login for owners) | Decide | Rif | Owners and admins can see all customer and payment data. |
| 18 | Email sending for sign-up and password reset from our own address | Open | Rif | Check the sender and that mail is not marked as spam on the new domain. |
| 19 | Real Inbox | Open | Claude / Darell | Reply, take over and close chats; today it is a sample in the test business only. |
| 20 | Receipts to chat for part payments: confirm wording with Darell | Open | Darell | The thank-you message is Darell's; the contract tells him to say the balance. |

## 3. Already in place (verified 22 Dec 2026)

- Database and server functions in Singapore (`ap-southeast-1`; website functions in `sin1`).
- Each business sees only its own data (row-level security, covered by the SQL tests; 59 test files pass).
- Customer files and payment proofs are in **private** storage (`contact-files`, `payment-proofs`); nothing is public.
- Consent is recorded per contact (notice version, channel, time) and the booking page and bot refuse to book without it.
- Customer invoice and receipt links are 64-character random codes, switched off when the invoice is voided or the link is replaced.
- A change log (`audit_log`) records who changed which record and which fields (never the values).
- Staff roles (owner, admin, front desk, provider) limit what each person can see; a customers CSV can be downloaded by the owner or an admin.
- Money: invoices are never deleted; payments, refunds and numbering are checked by the money tests and the chaos script.
- Booking invoices, links and receipts tested live and under load (22 Dec).

## 4. Security advisor, 22 Dec 2026 (what it said and why it is fine or not)

- 13 tables with row-level security and no policy: intended (internal bot tables, only the service role reads them).
- 42 functions callable by signed-in users, 2 by anonymous visitors (`team_invite_preview`, used by the invite page, and a trigger helper): by design, each checks access inside; revisit the trigger helper in item 15.
- 12 functions without a fixed `search_path`: item 15.
- Leaked-password protection off: item 7.
