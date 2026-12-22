# PDPA self-review (not legal advice)

A working review of Kopi Labs against Singapore's Personal Data Protection Act, written 22 Dec 2026 by Claude from the PDPC's published guidance and from what the product does today. **It is not legal advice and it is not a legal sign-off.** It finds the gaps and drafts the answers so that a lawyer, if one is ever hired, has a short job, and so that the team does not publish anything the product does not do. Re-check the points marked *verify* on the PDPC site before relying on them.

## Which role Kopi Labs has

- **For customers of a business** (parents, students, anyone who books or chats): the business is the *organisation* and Kopi Labs is its *data intermediary*, processing under a written contract. A data intermediary mainly carries the Protection, Retention Limitation and Data Breach Notification obligations, and must tell the organisation without undue delay when it has credible grounds to believe a breach happened. The organisation stays responsible for the rest, including consent and notice. ([PDPC: organisations and data intermediaries](https://www.pdpc.gov.sg/the-distinction-between-organisations-and-data-intermediaries-and-why-it-matters))
- **For the businesses' own staff and for our own accounts and marketing**: Kopi Labs is an *organisation* and carries all the obligations.

## Obligation by obligation

| Obligation | Where we stand | What to do |
|---|---|---|
| **Consent and notification** (customers) | The business is responsible, but our product helps: consent is recorded per contact (notice version, channel, time) and booking is refused without it. | Give each business a short plain-language notice it can show; go-live item 23 puts the responsibility in the contract. |
| **Consent from minors** | Students may be young. PDPC guidance: a child under 13 needs a parent or guardian's consent; 13 to 17 can usually consent if the notice is understandable, otherwise ask a parent. ([PDPC children's guidelines, Mar 2024](https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/advisory-guidelines/advisory-guidelines-on-the-pdpa-for-children's-personal-data-in-the-digital-environment_mar24.pdf), *verify still current*) | The draft notice is in plain language and says how age is treated. The bot's consent message should be short and readable by a teenager (Darell). |
| **Purpose limitation** | Data is used for bookings, reminders, invoices and chats. Marketing only if the customer opted in (`marketing_ok`). | Keep it that way; no new use without a new consent. |
| **Access and correction** | A business can download a customers CSV (owner or admin). Owner or admin can now download everything held about one person (Dec 2026). | Done; the business answers first, we help. The PDPC sets a time limit for answering; *verify the current number on the PDPC site and put it in the notice*. |
| **Accuracy** | Customers confirm their own name and child's level in the bot; staff can edit records. | Fine. |
| **Protection** | Per-business separation with automated tests; private storage; unguessable invoice links; roles. Gaps: no 2-step login for owners, leaked-password check off, no logged access for Kopi Labs staff, no read log. | Go-live items 7, 13, 14, 17. |
| **Retention limitation** | **Gap.** The PDPA sets no fixed period; data must stop being kept once the purpose is served and there is no legal or business need. Today nothing is ever deleted automatically. | Decide periods (go-live item 9) and build the clean-up. Invoices and payments are kept for the accounts. |
| **Transfer limitation** | Database and files are in Singapore. Chat messages go through the customer's chat platform (outside our control), and the website goes through a content network. | Sign the providers' standard data processing terms (item 24); state it in the notice. ([PDPC: cross-border transfers](https://www.pdpc.gov.sg/organisations/resources/guidance-by-topic/guide-to-cross-border-data-transfers)) |
| **Data breach notification** | **Gap.** No written plan. The organisation must notify the PDPC within 3 calendar days of deciding a breach is notifiable; a data intermediary must tell the organisation without undue delay. | One-page plan (item 21). |
| **Accountability: data protection officer** | **Gap.** At least one person must be designated and their business contact details published. ([PDPC guide on DPO information](https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/resource-for-organisation/instructionguide_managedpoinfo_28feb2025.pdf)) | Name one (can be a founder), publish the contact in the notice, optionally register it with the PDPC (item 22). |
| **Data protection policies** | The privacy notice is a draft; the terms page is a placeholder. | Items 3 and 4. |
| **Do Not Call** | Kopi Labs does not send marketing texts or calls to the public today. | Revisit before any outbound marketing to phone numbers. |

## What an actual lawyer would still need to do

1. Check the contract wording between Kopi Labs and each business (item 23) and the terms of use.
2. Confirm the retention periods suit the accounting and tax rules for invoices.
3. Say whether anything about tutors who teach children (the ID check in `tutor_profiles`) needs more than this.
4. Sign off the notice text.

Budget for a short, fixed-scope review (the notice, the terms and one customer contract). It is likely a one-off, not an ongoing cost. For free guidance in the meantime, the PDPC publishes guides and checklists for organisations at [pdpc.gov.sg](https://www.pdpc.gov.sg/Business-Owner); start with the data protection officer and breach notification guides there.
