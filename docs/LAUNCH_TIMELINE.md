# Launch timeline

From today (30 Dec 2026) to the first pilot business. It covers the launch only: PDPA, contracts, registration, WhatsApp, the pilot and the product.

**Dates are targets.** A phase moves on when its gate is met, not by the calendar (blueprint p.15). "Item N" is a row in the [go-live checklist](GO_LIVE.md#1-must-do-before-real-customers), which has the detail and the current status.

```text
 WEEK               WORK                                             META (WhatsApp)

 1  30 Dec-3 Jan    Privacy notice v7, registration, domain,
                    Pro plans, lawyer booked
                      |
 2  4-10 Jan        Fresh production database, bot moved,            submit verification
                    drafts to the lawyer, demos                        |
                      |                                                |
 3  11-17 Jan       Full test on staging, restore test,                | about 2 weeks,
                    lawyer's comments back                             | not guaranteed
                      |                                                |
 4  18-24 Jan       Staff guide, contracts final,                      |
                    WhatsApp templates submitted                       |
                      |                                                v
 5  25-31 Jan       Real WhatsApp tests, the centre signs  <-------  decision (target ~27 Jan)
                      |
                 *** GO / NO-GO: Fri 29 Jan ***
                      |
 6  1-5 Feb         The centre set up, staff trained
                      |
    6-8 Feb         Chinese New Year
                      |
    ~15-19 Feb   *** PILOT STARTS: Telegram + WhatsApp ***
                      |
    after           Weekly check-ins, review, then centres 2 and 3
```

## Where we are (30 Dec)

- **Built:** bookings, the booking page, the dashboard, the Inbox, invoices and the Telegram bot. The bot runs on two test centres with fake data.
- **Blueprint Phase 0:** the build is done. Its gate, 1 pilot business live, is not met yet.
- **WhatsApp:** the bot side is built and tested with fake messages. It is waiting on Meta.

## Week by week

"Who" is filled in where it's agreed; the rest is to agree.

### Week 1: 30 Dec - 3 Jan

| What | Who | Checklist |
|---|---|---|
| Privacy notice v7 on the test centres: the website page (#61), the Inbox wording (#62) and the bot | Rif, Jun Hong, Darell | item 3 |
| Register the company (ACRA, the business licence) | Rif | item 25 |
| Pick the permanent domain, with an email address on it | Rif | items 1, 2 |
| Book a lawyer | Rif | |
| Start Supabase Pro and Vercel Pro, and sign their data processing agreements (DPAs) | Rif | items 5, 24 |
| Decide the WhatsApp route: Meta Tech Provider sign-up (Rif to confirm with Meta whether going through a WhatsApp provider needs it too) | Rif | |
| Target list of centres, first messages sent | | |

### Week 2: 4 - 10 Jan

| What | Who | Checklist |
|---|---|---|
| A fresh production database. Today's becomes staging, and the test data stays there | Rif, Darell | |
| Check the new production: every migration applied, no seed, no demo centre with public codes (only the unlisted test centre) | Darell | |
| The bot moved into KopiLabs, as production and staging | Rif, Darell | |
| Website: Production uses the production database, Preview uses staging | Rif, Jun Hong | |
| New keys and settings for each: database keys, the bot's hook secret, Vault values, timed jobs, webhooks | Rif, Darell | |
| Daily backup pointed at the new production | Darell | |
| Monitoring: uptime monitor on the bot (Darell) + item 16's email alert (Rif) | Darell, Rif | item 16 |
| Security hardening (details kept private) | Rif | |
| Contract drafts to the lawyer | Rif | items 4, 23 |
| **Meta business verification submitted.** Needs the company registration and the domain email. The answer takes about 2 weeks, not guaranteed, so submit by Thu 7 Jan | Rif | |
| Demos to centres | | |

```text
 STAGING                                         PRODUCTION
 +---------------------+                         +---------------------+
 | Test centres        |                         | Pilot centre, plus  |
 | Fake data           |  -- try on staging -->  | our unlisted test   |
 | Test bots           |         first           | centre, a bot each  |
 | Its own database    |                         | Its own database    |
 +---------------------+                         +---------------------+
```

### Week 3: 11 - 17 Jan

| What | Who | Checklist |
|---|---|---|
| Full test on staging, start to finish | Darell | |
| Dashboard tested on staging: Inbox, invoices, booking page | Jun Hong | |
| Staging and production proven separate: a staging deploy can't touch production | Darell | |
| Smoke test on production, in an unlisted "Kopi Labs test" centre with its own test bot: book, cancel, then delete the test customer from the dashboard. The centre is kept for a quick check after each deploy: no public codes, never real data | Darell | |
| One restore test from production's backup | Rif, Darell | item 6 |
| Leaked-password protection on | Rif | item 7 |
| Lawyer's comments back | Rif | |
| WhatsApp onboarding for a centre: the Tech Provider sign-up or the provider's setup | Darell, Rif | |
| A centre agrees in principle | | |

### Week 4: 18 - 24 Jan

| What | Who | Checklist |
|---|---|---|
| Staff guide for the centre | Darell | |
| Contracts finalised | Rif | items 4, 23 |
| WhatsApp message templates submitted | Darell, Rif | |

### Week 5: 25 - 31 Jan

| What | Who | Checklist |
|---|---|---|
| Meta's decision, target around 27 Jan | | |
| WhatsApp tests with real messages | Darell | |
| The centre's WhatsApp number and display name | | |
| "Send to customer's chat" for invoices on | Rif | item 12 |
| The centre signs | | item 23 |
| **Go / no-go, Fri 29 Jan** | Rif, Darell, Jun Hong | below |

### Week 6: 1 - 5 Feb

- The centre is set up on production: services, tutors, hours, FAQ and its privacy contact.
- Its staff are trained.
- Chinese New Year is 6-8 Feb. The days after it are left free, in case something slips.

### Pilot: around 15 - 19 Feb

- Starts on Telegram and WhatsApp with one centre.
- Then a weekly check-in with the centre, and the pilot numbers.
- The 2nd and 3rd centres come after the review.

## Contracts for the lawyer to review

1. **Terms of use** (item 4) and the **centre agreement** with the data processing clause (item 23).
2. **Privacy notice**, on the website and in the bot (item 3).
3. **Pilot agreement:** pilot terms as in the blueprint.
4. **Founders' agreement**, including who owns the code.

## Go / no-go: Fri 29 Jan

Every line must be a yes:

- [ ] The company is registered (item 25)
- [ ] Meta: the business is verified, and the display name and templates are approved
- [ ] The DPAs are signed (items 5, 24)
- [ ] A backup has been restored in a test (item 6)
- [ ] The fresh production database is ready
- [ ] The contracts are reviewed, and signed by the centre (items 4, 23)
- [ ] The permanent domain is live (items 1, 2)

**If only Meta is late:** wait, or start the pilot on Telegram and turn WhatsApp on once it's approved.

**If anything else is a no:** the pilot moves. No real customer data goes in before every other line is a yes.

## After the pilot

Tutor photos and AI answers. Both come after the DPAs, and each needs an update to the privacy notice first.
