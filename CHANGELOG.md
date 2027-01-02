# Changelog

What changed on the website, newest first. Add a line here with every pull request.

## 2 Jan 2027: tidier invoices and payments, and your logo in the dashboard (Jun Hong)

- **Invoices and Payments:** nothing touches the edge of its box any more, the gaps are even, and everything on an invoice's page has the same width.
- **On a phone:** each invoice and payment is a small card, so the amount, the status and Record payment are no longer cut off. The customer's own invoice page fits too.
- Printing an invoice prints only the invoice.
- **Your logo** now also shows at the top left of the dashboard, where you choose a business, and on the login page of a browser where your business was opened before. Without a logo, everything stays as it was.
- **Crop your logo:** after choosing a picture you move and zoom it inside a square, and see how it will look on the booking page and in the menu before saving.
- **Setting up:** the list on Today stays after the first booking, with only what is left, until it is all done or you press Hide. Services count as done once one has a price.
- **Front desk** is no longer sent to Settings pages they can't open; they are told who to ask.
- **A customer's page** shows what they owe (owner and admins only), with Record payment beside each unpaid invoice.
- **Weekly bookings** can be cancelled together: "Cancel this and the 7 after it". The dates are listed first. The customer still gets one message for each, as before.
- **Invoices for a whole month:** Invoices has a new **To invoice** tab. It lists everyone with bookings in a month and no invoice for them yet, with what each comes to. Change or untick anyone, then create all the invoices in one press; they show up under Unpaid. A customer already invoiced for that month is left out, and anyone with a prepaid package or another recent invoice is left unticked to check first. If automatic sending is on, customers on the bot get these invoices like any other.
- Bot impact: none. No database change.

## 29 Dec 2026: landing page motion, and logos ready for the booking page (Jun Hong)

- **Landing page:** each section plays one small moment the first time you reach it. The problem and fix cards play out in order, the calculator counts up, the menu board fills in and gets its red stamp, and one line runs through the three steps. A line in the menu bar shows where you are, and questions open smoothly.
- With "reduce motion" on, or without the script, everything is simply there.
- **Logo:** the booking page now carries the picture itself, so it doesn't need a second address. A logo can be up to 1 MB (it is made small before it is sent). Uploading needs the storage from PR 66 on the live database.
- Bot impact: none.

## 29 Dec 2026: a Today page you arrange yourself (Jun Hong)

- **Favourites:** up to 8 one-press buttons at the top of Today, such as New booking, Record payment or Share link. Inbox and Record payment show how many are waiting.
- **Widgets:** press Customise to add, remove, move or resize each part of the page. Drag it, or use the arrows. The page starts as it was before.
- **Two new widgets to add:** Next up, and Money to collect (owner and admin only).
- **It is personal:** the layout is saved with each person's login, once per business, so it follows them from laptop to phone and nobody else's page changes. People are only offered what their role may see.
- **Small movements:** the numbers roll to their new value when you change the period, the tick in a green message draws itself, and the menu's highlight glides to the page you pressed. All are off with "reduce motion".
- No database change. Bot impact: none.

## 29 Dec 2026: forms that keep what you typed (Jun Hong)

- **Inviting someone:** after a mistake, the role stays the one you picked. It used to go back to Front desk without saying so.
- **Recording a payment, and changing a customer's details, a service, a team member or your business, booking rules, FAQ and privacy settings:** a mistake no longer wipes what was typed, and the message shows in the form.
- **New invoice:** the page moves to the message when something is wrong.
- No database change. Bot impact: none.

## 29 Dec 2026: safer forms and pages (Jun Hong)

- **Working hours and customer notes** check that the person belongs to the business that is open before saving.
- **Other websites can't show our pages inside a frame.** This also covers booking pages: link to them, don't embed them.
- No database change. Bot impact: none.

## 26 Dec 2026: upload your logo (Jun Hong)

- **Settings > Business > Your logo:** the owner or an admin can upload, change or remove the business's logo. It is saved as soon as a picture is chosen.
- **The logo shows at the top of the booking page** in place of the initials, in every theme. Wide logos keep their shape.
- Big phone photos work: the picture is made small in the browser first, which also removes hidden details such as where a photo was taken.
- PNG, JPG or WebP. The server checks what the file really is, not only its name.
- **Needs `20261231100000_business_logo.sql` (Rif) on the live database first.** Without it, uploading says the logo wasn't changed; everything else works. Bot impact: none.

## 26 Dec 2026: a new booking page, with six themes (Jun Hong)

- **One clean layout for every business's booking page:** initials, name, one strong Book button, then rows for WhatsApp, lessons and prices, the map and opening hours.
- **Six themes to pick from** in Settings > Business: Clean (the default), Bold and Night use the business's own colour; Sunset, Matcha and Sky have their own. They replace Simple, Shophouse, Lit window and Hawker stall; a business that used one of those now shows Clean.
- **The next free times show on the Book button,** for the first service that has any (trial first). They come from the same database function as the bot's times and are at most a minute old. If they don't load, the page opens without them.
- **All active services and prices** open from one row, instead of only the first four.
- **Settings > Business > On your booking page:** one line about the business and up to five links. Instagram, Facebook, TikTok and YouTube links without words show as small icons. Owners only.
- Not yet: the business's own logo. It needs a public storage place in the database.
- No database change; the new choices are saved in `workspaces.settings.page` and `settings.shopfront`. Bot impact: none.

## 26 Dec 2026: a stirring cup while things load (Jun Hong)

- **Buttons show that they were pressed.** The Kopi Labs cup, seen from above, is stirred on the button until the work is done. The button keeps its size.
- **Pages and menus too:** the cup replaces the icon of the menu item you pressed, sits on calendar arrows, days and lessons, and waits at the top of the page for rows, text links and filters.
- **Pressing twice while it saves does nothing,** so a slow connection no longer makes two notes or two payments.
- **"Are you sure?" pop-ups stay open until it is done,** then close themselves. They used to close at once and showed nothing.
- For people who asked their device for less movement, the cup fades instead of turning.
- No database change. Bot impact: none.

## 26 Dec 2026: the parent's phone in the Inbox, and clearer words (Jun Hong)

- **The parent's phone number shows at the top of their chat** in the Inbox, if they gave one. Tap it to call.
- **Words that were wrong for a team with nobody on Telegram:** the Inbox and Today no longer say that new messages show in Telegram. They say the messages don't show here yet, and go to the Telegram staff chat if there is one. With replies off, front desk and admins are told to ask the owner to turn them on.
- **Settings > Bot and FAQ:** the "Reply from the Inbox" switch says that a change takes up to 5 minutes to reach the bot.
- No database change. Bot impact: none.

## 25 Dec 2026: the Inbox's note about Telegram, at every width (Darell)

- **The note under a chat's name shows on a wide screen too.** It was hidden from 1360 px, where the side panel shows the next lesson. It now reads: "Before the new privacy notice, their messages aren't saved here. They reach your Telegram staff chat, if you have one." (Before, it said they show in the Telegram staff chat, which isn't so for a business with no staff on Telegram.) It still goes once the bot saves customers' messages here (`MESSAGES_SAVED`).

## 25 Dec 2026: no second free trial through the booking page (Rif)

- GitHub issue 26 item 1 (from Darell): a child who took the free trial through the bot could take it again on the booking page. `web_book` now refuses a trial when a child with the same name under the same phone number already holds or used it (migration `20261230100000_web_book_one_trial.sql`). Darell asked for `web_book` to match the parent across bot contacts like `staff_book`; that would reverse the existing privacy rule (a web booking never attaches to a bot user's account, since anyone can type another person's number), so the check is by phone and name instead and the booking stays on its own record. Bot impact: none (`bot_book` and `book_service` untouched). Test `web_book_one_trial.sql` fails before and passes after; 64 tests pass.

## 25 Dec 2026: privacy page says how long chat messages are kept (Rif)

- `public/privacy.html`: chat messages with a business's team, and the team's replies, are kept for up to 12 months after the chat ends, then deleted. Before, the page said messages stay as long as the business keeps the customer. This matches the daily clean-up in kopilabs-website#55, which must be live first, and the bot's privacy notice v7.
- No database change. Bot impact: none; notice v7 waits for this page.

## 25 Dec 2026: the Inbox doesn't miss parents or lose replies (Jun Hong)

- **New switch in Settings > Bot and FAQ: "Reply from the Inbox"** (`settings.inbox_replies`, owner only, needs an active bot). It is **off until the owner turns it on**, and then the Inbox has no reply box and says to reply from the Telegram alert. Before, every business could press Send, even with no bot running to carry the reply.
- **"Passed to the bot" instead of "Sent":** the page can't see yet if a reply was delivered.
- **A parent who writes back isn't hidden:** until their messages are saved here (`MESSAGES_SAVED`), a chat we replied to says new messages show in Telegram, and Today and the Inbox no longer say "All answered" while such chats are open.
- **A dropped connection:** pressing Send again doesn't send the same reply twice, the page stays instead of turning into the browser's error page, and it says there is no connection.
- **Typing is kept:** while another reply is sending, and after the page reloads (in that browser tab).
- **Long chats load in full** (the database gives 1,000 rows at a time), and lessons that didn't load say so instead of "None booked".
- **Screen readers** no longer hear the 10-minute countdown every second.
- No database change. **Bot impact:** `settings.inbox_replies` can now be true. The bot also reads it to decide if parents' messages are saved, once the new privacy notice is live.

## 23 Dec 2026: the Inbox is connected (Darell)

- **Real chats:** everyone who asked for a person, with what was said since, the child and their next lesson. It reads again every 10 seconds and after every button. A chat with no saved messages yet shows only why they need the team: the bot saves a parent's messages only once the privacy notice says so.
- **The buttons work:** Send (and Take over), Close chat, Keep open, Undo, Reopen and reply, and "Show closed chats for" (owner and admin). The database checks every one again (kopilabs-website#52). A refusal shows as a line on the page.
- **When the bot takes over is the database's call** ("Finished", or the parent's goodbye after a staff reply), so the page and the bot always agree. `isBye` is gone from the page.
- **Closed chats:** the setting is display only. Shortening it hides older closed chats; nothing is deleted. "Reopen and reply" keeps the earlier messages, with a "Reopened" line.
- **Menu:** the number of chats waiting for a reply is next to Inbox (it was next to Today), on Today and the Inbox. Today no longer counts a chat that is counting down to the bot, and says "Reply in the Inbox". The reply box says "They get it in their chat with us" (not Telegram).
- **Small things:** Send and Enter do nothing while a reply is going, so one press is one reply. A reply can be 2,000 characters, as the database allows. A customer on WhatsApp shows "On WhatsApp: reply from the Telegram alert for now" instead of the reply box and Close chat (the Inbox can't reach WhatsApp yet, so the bot couldn't tell them it's back). A chat the customer ended says "Closed, the bot is answering them". Until the bot saves customers' messages here (its privacy notice v7: `MESSAGES_SAVED` in `shape.ts`), each chat says "Their messages show in your Telegram staff chat for now."
- **Several businesses (kopilabs-website#56):** the Inbox shows and changes the business picked at login or with Switch business, like every other page. A button pressed in a tab still on another business saves nothing, says "This tab was on another business, so nothing was saved.", and the page moves to the open business.
- **[Open in Inbox] from a staff chat names the business:** `/dashboard/inbox?b=<business>&c=<chat>` goes through `/dashboard/inbox/open`, which opens that business only if you're a member of it (your own memberships, as the picker checks), else shows the picker. Test: `node --test --experimental-strip-types tests/web/inbox-door.test.mjs`.
- **No Reopen for a WhatsApp chat:** the Inbox can't reply on WhatsApp yet, so a reopened WhatsApp chat got stuck with staff. A closed WhatsApp chat says so instead.
- **Merge order:** first kopilabs-website#52 on the live database, then the bot restarted on its updated `wa-refactor` branch, then this. Today breaks before kopilabs-website#52 is live (it reads `handover_at`).
- **Bot impact:** this needs the updated bot. An older one (its `main`) doesn't deliver Inbox replies, and doesn't stop a "Finished" countdown when the customer writes again.

## 23 Dec 2026: the booking link page shows Telegram only for a business's own bot (Darell)

- **Telegram button:** only when the business has an active Telegram bot of its own. Before, a business without one got the shared Kopi Labs bot, which isn't run on the live backend yet, so a customer who tapped it got nowhere.
- **WhatsApp** shows as before, only if `settings.whatsapp_number` is set. With neither, the page says "Chat booking is coming soon." (and the phone number, if there is one).
- **Settings > Business** preview matches: no Telegram button without an active bot.
- No database change. Bot impact: none (the shared bot's `?start=<slug>` is just no longer linked).

## 23 Dec 2026: password reset works in any browser (Jun Hong)

- **Fixed:** the link in the reset email only worked in the browser that asked for it. Opened anywhere else, such as on a phone, it said "That email link didn't work". Now it opens in any browser.
- **The reset page says whose password it is.** An old or used link says so, with a button to send a new one. Setting the password you already have tells you that you can log in with it.
- **Resets asked for on a laptop (`localhost`)** open on the live site, because Supabase only allows links to go there. The home page passes them on to the reset page.
- No database change, and no change to the Supabase settings. Bot impact: none.

## 23 Dec 2026: pick a business at login, and a booking link page (Jun Hong)

- **One login, several businesses:** after logging in, someone who belongs to more than one business is asked which one to open. "Switch business" is in the menu. People with one business see no change. Before this, the dashboard always opened the first business they joined.
- **Two tabs can't mix businesses up:** after switching in one tab, the other tab moves to the new business when you go back to it, so nothing is saved to the wrong one.
- **Booking link page (`/<link name>`):** a small shopfront in the business's own theme, with Telegram and WhatsApp buttons, its first four services and prices, hours and address. It replaces the unstyled web form, which is switched off but kept in the code. Prices were already public on the old form; a price left empty is not shown.
- **Fixed in Settings:** saving a second time in a row worked, but the screen kept showing the old values. It now updates every time.
- **Four shopfronts to pick from** in Settings > Business: Simple (the default), Shophouse, Lit window and Hawker stall. Owners only. The choice is saved in `workspaces.settings.shopfront`.
- **On a laptop without the server key,** staff who are logged in can still preview their own business's booking page. The Telegram button there does nothing.
- **Settings > Business:** the booking link to copy, its QR code to download, and an optional WhatsApp number. Without a number there is no WhatsApp button.
- **Needs on Vercel:** `SUPABASE_SERVICE_ROLE_KEY` (already used by the old page). Set `PUBLIC_BASE_URL` before printing QR codes, so they hold the permanent address.
- No database change. **Bot impact:** the page opens a business's own bot with `?start=web` or `?start=qr`, and the shared bot with `?start=<link name>`. See `docs/WEB_CONTRACT.md`.

## 22 Dec 2026: Inbox for every business, empty until it is connected (Jun Hong)

- **The Inbox is in the menu of every business** for the owner, admin and front desk (not tutors). It is empty and says it isn't connected yet, with a link to Today, where people waiting for a reply already show.
- **The made-up parents are gone**, with everything that pretended to send. `src/lib/sample.ts` and `SAMPLE_CHATS` are no longer used. Today is the same in every business again.
- **For whoever connects it:** `dashboard/inbox/chats.ts` lists what to read and which database function each button needs. Until then those buttons refuse, so no reply can look sent when it wasn't.
- No database change. Bot impact: none.

## 22 Dec 2026: calendar finishing touches (Jun Hong)

- **Fixed:** a week or month with more than 1,000 bookings left out the last ones without saying so. All of them now load (also for the Today page).
- **Lessons show who is coming:** the student's name, or for a group class how many places are taken ("3 of 6 places"). In every view, phones included.
- **Working hours show on the calendar** ("By time" and Day): time nobody works is grey, and someone without hours says "No hours set". The grid is long enough to show everyone's hours. Closed days are striped again.
- **Click an empty time to book it.** New booking opens with that day and time (and the person, if one is on screen) already chosen, and says so if they aren't free. Up to 3 weeks ahead, the same as New booking.
- **Lesson panel:** Call, WhatsApp and Open customer for each person booked.
- **New bookings appear by themselves,** about once a minute while the calendar is on screen. It waits while a form is in use.
- **Drag a lesson to another time** (By time and Day, with a mouse). The free times show as dashed boxes, and days that person can't do turn grey and say why. Dropping it opens the side panel with the old time and the new one, where the day and time can still be changed. Nothing moves until "Move it" is pressed. A group moves together. It stays with the same person.
- **Click a lesson to change it:** day, time, service, staff member, length and how many people it holds, for everyone in it at once or not at all. Only free times are offered. A new time or person tells the team and the customer; a new service, length or size alone messages nobody. "+ Add someone" books another person into a lesson with room. In a group, one person can still be moved alone. If somebody else changed the lesson while it was open, nothing is saved and the calendar says so.
- **Bot impact:** `booking_rescheduled` can now arrive with `old_start` equal to `start_at` and an `old_provider`, when only the staff member changed. The message should then name the new person instead of saying the time moved. See `docs/BOT_CONTRACT.md`.
- **"Edit details" for each person:** names, phone and email. This changes the customer's record and their other bookings under the same name; no message is sent.
- **Easier for everyone to use:** the whole calendar works by keyboard (Escape closes the side panel and returns to the lesson), screen readers hear each lesson in full, small grey text is darker, and buttons are bigger on phones. Moving between days no longer reloads the page or loses the scroll position. "Skip to content" is on every dashboard page. An automatic check (axe-core, WCAG 2.2 AA) finds nothing left on the calendar in any view.
- **Each lesson can have its own size.** "How many people?" is a question of its own in New booking, after the time (not for trials), and a box when changing a lesson. A number below the people already booked can't be chosen. Customers can't book themselves into a one-to-one lesson that staff opened up.
- **Database change, `20261225100000_lesson_size.sql`:** live since 22 Dec 2026. It only adds, and the website from before this change keeps working with it.
- **Also fixed:** doing the same thing twice in a row (attended, undo, attended) saved but showed the old screen; closing a day lost the staff filter; names were cut off on narrow lessons; "By staff member" left the row of someone without hours blank; the words on the red cancel button were too pale.

## 24 Dec 2026: booking caps hold under a rush (Rif)

- Stress test of the live caps found a gap: 30 requests arriving at the same moment on one phone number let 5 to 7 bookings through instead of 5, and a business flood went a little over 60. Web bookings of one business now take turns while the caps are checked (new migration `20261224140000_web_booking_cap_lock.sql`). New stress script `supabase/chaos/booking_caps_chaos.sh`: 3 rounds of 30 simultaneous bookings plus a flood of 120; exactly 5 per phone and exactly 60 per business, 3 runs in a row. Bot impact: none (`bot_book` untouched). Full suite 63 PASS.

## 24 Dec 2026: booking page caps, platform status, security clean-up (Rif)

- **Booking page caps** (`web_book`): a phone number can hold at most 8 upcoming web bookings and make 5 an hour at one business; a business takes at most 60 web bookings and 60 new web customers an hour. Together with the existing 5 per 10 minutes per visitor, one person (or one bot script) can no longer fill a business's calendar by changing phone numbers. Visitors see a readable message. Tested end to end on the local booking address: 5 bookings, the 6th refused with the message.
- **Platform status**: new `/api/status` (and database function `platform_health()`) reports whether the five scheduled jobs are running and whether the bot answers; 503 on a real problem. Setup for a free email alert in `docs/MONITORING.md`. Found while building it: on the live database the bot's address and secret are not stored, so the bot's every-minute timer does nothing; it shows as a warning until Darell's bot is hosted.
- **Security advisor**: 12 helper functions now have a fixed `search_path`; trigger helpers can no longer be called through the API. No behaviour change (full suite passes).
- Bot impact: none. New tests `web_booking_caps.sql`, `platform_health.sql`, `function_hardening.sql` (63 test files pass). Checked: money audit and erase stress script still clean.

## 24 Dec 2026: privacy notice published, privacy runbook (Rif)

- `public/privacy.html` is now the real privacy notice (it was a placeholder): who we are (sole founder, not yet a company), the two roles (business and Kopi Labs), what is collected, who sees it (Supabase, Vercel, the chat app), no advertising or tracking cookies, where it is kept (Singapore), how long (customer records while the business keeps them; invoices and payments 5 years; 90 days after a business leaves), rights, children, security and breaches.
- New `docs/PRIVACY_RUNBOOK.md`: what to do in a breach, when someone asks for their data or erasure, and when a business leaves. Go-live items 3, 9, 21, 22 updated; item 25 added (register the company, then update the notice).
- `public/terms.html` is still a placeholder.

## 24 Dec 2026: see and erase everything about one customer (Rif)

- New customer page panel **Personal data > Download their data** (owner and admin): one JSON file with everything held about the customer and their children, to answer a request for a copy of their data. New database function `export_customer_data`.
- **Delete customer** now goes through one new database function, `erase_customer`, in a single step. Before, it removed the customer, notes, messages and files but left copies of their name, phone and chat id in old lead rows, bot sessions, chat links and the booking's student name, and the private invoice link still opened. Now all of those are removed, their invoice links stop working, and invoices, payments and past bookings stay (the business must keep its accounts; past bookings lose the name). Still blocked while a lesson is coming up.
- Bot impact: none to the functions. An erased customer who messages the bot again arrives as a new person and goes through the privacy notice and consent again (noted in `docs/BOT_CONTRACT.md` section 9).
- Tested: new `customer_data_rights.sql` (60 test files pass), and by hand in the browser on a local test business (download, then delete).
- Stress tested locally (19,000 invoices): a customer with 5,000 messages, 1,500 bookings and 300 invoices exports in 0.1 s (3 MB); 600 customers erased in parallel (8 workers) with invoices, payments and the booking-invoice job running at the same time: no errors, other customers untouched, money audit all zeros. This found one real bug, fixed before merge: an invoice created at the very moment its customer was erased could escape with a live public link. Erase now locks the customer first. New repeatable script `supabase/chaos/erase_chaos.sh` (invoice-during-erase race, five people erasing the same customer, 300 parallel erasures).

## 23 Dec 2026: go-live checklist and privacy notice draft (Rif)

- New `docs/GO_LIVE.md`: what must be true before real customers (domain and `PUBLIC_BASE_URL`, privacy and terms pages, Supabase Pro with backups and a data processing agreement, delete/export one person's data, retention rule, rate limiting on the booking page, the bot's receipt link), checked against the live database, plus what is already in place and what the security advisor said.
- New `docs/PDPA_SELF_REVIEW.md`: an obligation-by-obligation review against the PDPA (Kopi Labs is a data intermediary for customers' data and an organisation for staff and account data), with gaps and what a lawyer would still need to check. Not legal advice. Adds go-live items 21 to 24 (breach plan, data protection officer, customer contract with a data processing clause, provider agreements).
- New `docs/PRIVACY_NOTICE_DRAFT.md`: a draft privacy notice that matches what the product does, with blanks and a list of points to confirm. Not published: `public/privacy.html` and `public/terms.html` are unchanged placeholders until the blanks are filled and it is reviewed.

## 23 Dec 2026: receipt link in the customer's payment message (Rif)

- When a payment is recorded the customer already gets a thank-you in the chat. It can now carry a link to their receipt: new bot function `bot_receipt_link` gives the bot the customer's private link (the same one as the invoice, opened on its Receipt tab). Add only; migration `20261223110000_receipt_link.sql`, test `receipt_link.sql`. This finishes the chat side of issue #30.
- The invoice page now shows the customer link card for paid and partly paid invoices too, with a Copy link for the receipt and one for the invoice, so staff can send a receipt by hand. The Send to customer's chat button stays for unpaid invoices only.

## 23 Dec 2026: stress test fixes, invoice numbers past 9,999 (Rif)

- Found by stress testing booking invoices with 11,000 invoices: invoice 10,000 was numbered INV-1000, the same as invoice 1,000 (receipts the same), because the number was padded with a function that also cuts longer numbers. Numbers are now INV-9999, INV-10000, INV-10001. No business is near 10,000 yet; invoicing every booking could get a busy centre there within a year. Numbers already issued do not change. Migration `20261223100000_invoice_number_width.sql`, test `invoice_numbers.sql`.
- The booking invoice check now looks again before it starts a booking, so several copies running together stay quiet (the database already stopped a double invoice). The money chaos audit no longer calls a refunded, voided invoice "holding money".
- Stress results (local): 4,500 booking invoices in 1.3 s; 4 copies of the check plus manual invoices at the same time: every booking invoiced once, no duplicate numbers, no gaps; 2,000 cancellations with 200 paid: 1,800 voided, all paid ones untouched.

## 23 Dec 2026: invoices made from bookings (Rif)

- New setting, off by default, in Invoices > Details: "Create an invoice for each booking automatically". When on, a check every 5 minutes makes an unpaid invoice for each booking made after it was turned on, for a service with a price (not a free trial), when the customer is known and does not hold unused package lessons. The invoice says "From a booking" in the list, has its private link, and is sent to the customer's chat if automatic sending is on too. If the booking is cancelled before the invoice is paid, the invoice is voided; a paid one is left for the team to refund. Booking logic is not changed. Migration `20261222120000_booking_invoices.sql`, test `booking_invoices.sql`.

## 22 Dec 2026: private invoice links, and sending an invoice to the customer's chat (Rif)

- Every unpaid invoice now has one private link (a long random code, never the invoice number) that opens the current invoice with no login, and its receipt once paid. It is made once and stays the same, so a part payment or a correction shows on the same link. It stops working when the invoice is voided or when staff press Replace link. The page is never indexed or cached, and the PDF download works from the same link.
- On an unpaid invoice, a "Customer link" card shows the link with a Copy button, whether it was sent, Replace link, and Send to customer's chat. Sending only queues the invoice; the chat bot sends it. The send button stays hidden on the live site until the bot side is ready (`INVOICE_SEND=1`). Set `PUBLIC_BASE_URL` to the permanent address before real customers get links.
- Every new invoice gets its link the moment it is made, and the Invoices list has a Copy link button on each unpaid row. New setting, off by default, in Invoices > Details: "Send new invoices to the customer's chat automatically". When on, an invoice for a customer who has a chat is queued for the bot as soon as it is made (by staff or by the bot); a customer with no chat is left for staff to send by hand. Migration `20261222110000_invoice_auto_send.sql`, test `invoice_auto_send.sql`.
- New functions for the bot (`bot_due_invoice_messages`, `bot_claim_invoice_message`, `bot_release_invoice_message`, `bot_mark_invoice_unsent`) in `docs/BOT_CONTRACT.md`. Add only; migration `20261222100000_invoice_links.sql`, test `invoice_links.sql`.

## 22 Dec 2026: Inbox sample on for our test business (Rif)

- Jerry's Inbox sample was merged into his booking branch and never reached the live site. It is now on `main`, shown only in our own test business (`rifrif-teach`, list in `src/lib/sample.ts`), on our computers and with `SAMPLE_CHATS=1`. Everyone else, including real businesses, still sees "Inbox" under Coming soon. It is still a sample: made-up parents, nothing saved or sent. No database change.

## 22 Dec 2026: totals stay right and pages stay fast with thousands of invoices (Rif)

- Found by stress testing with 3,000 invoices and 2,500 payments: the database never returns more than 1,000 rows per request, so the Invoices totals (money owed, invoices this month) and the Payments totals silently stopped counting at 1,000, and the New invoice customer picker stopped at 1,000 customers. Everything that needs a full total now reads in pages until it has all rows.
- The Invoices and Payments pages draw at most 300 rows (with a note and search), so they stay fast: Invoices went from 7.7 s and 4.9 MB to 1.1 s and 0.5 MB, Payments from 8.6 s and 5.3 MB to 2.1 s and 0.9 MB. Search and the Paid / Void tabs now ask the database, and their counts are exact. The CSV still has every payment and refund. No database change.

## 22 Dec 2026: faster dashboard, server moved next to the database (Rif)

- The database is in Singapore but the website's server ran in the US East by default, so every database call crossed the world: dashboard pages took 2 to 4.5 seconds with almost no data, and saving a customer or invoice took 20 to 30 seconds. The server is now pinned to Singapore (`vercel.json` regions). No database change.

## 22 Dec 2026: Void after a full refund (Rif)

- An invoice whose money was all refunded can now be voided from the invoice page (the Void button only showed when nothing had ever been paid, so a fully refunded invoice stayed open and counted as owed). Found in the first smoke test on live. No database change.

## 21 Dec 2026: Inbox sample for parent chats (Jun Hong)

- **New Inbox page** (`/dashboard/inbox`): chats on the left, the open chat in the middle, the child and next lesson on the right. Reply, take over, close, undo, reopen, search, and choose how long closed chats are kept.
- **It is a sample.** The parents are made up, nothing is saved to the database and nothing is sent. It is hidden on the live site: `src/lib/sample.ts` shows it only in development, or with `SAMPLE_CHATS=1`. Tutors don't see it.
- With the sample on, Today shows a short "Waiting for your reply" list that opens the Inbox. The live Today page is unchanged.
- No database change. The real version needs functions to save a reply and close a chat, and the bot to send replies on Telegram.

## 21 Dec 2026: New booking asks one question at a time (Jun Hong)

- **New booking** no longer has a "Show free times" button. Each answer opens the next question (what for, with who, which day, what time, who is it for) and folds into one line with a Change link.
- Only people who do the chosen service are offered. A question with one possible answer is filled in. Services nobody does yet are named, with a link to Settings.
- If the time was just taken, the form stays open with everything that was typed.
- `staffBook` now returns a problem code instead of redirecting when a booking fails. No database change.

## 21 Dec 2026: weekly repeat bookings, one Settings menu, pricing cards (Jun Hong)

- **New booking can repeat every week** for 4, 8 or 12 weeks. Weeks that aren't free are left out and listed in the message. Not offered for trials. Each lesson is a normal booking: it can be moved or cancelled on its own, and sends its own message.
- **Settings:** Customer fields and Activity log keep the Settings menu on screen, like every other section. All of them share `settings/frame.tsx`.
- **Activity log** redesigned: wider, grouped by day, with coloured Added / Changed / Deleted labels. Four filter buttons match its columns (When, Who, What happened, Fields changed) and apply on click, beside a search by name.
- **Landing page:** the Kopi and Kopi Gao cards list what is built (team logins, booking rules, import, follow-ups, reports, activity log). Several branches says "coming soon".
- No database change.

## 21 Dec 2026: packages, PayNow QR, bot hooks and one simple word list (Rif)

- Packages: sell a bundle ("10 sessions, $600") on an invoice; once paid the customer holds the credits ("7 of 10 left") and the team ticks one off. Packages and the invoice details now live on tabs of the Invoices page, which also shows a money summary, overdue invoices, search and status tabs.
- Unpaid invoices carry a PayNow QR (PDF and page) when a PayNow number or UEN is saved. New dependencies `qrcode` and `pdf-lib`.
- For the bot (Darell): four new add-only functions `bot_list_packages`, `bot_my_packages`, `bot_my_invoices`, `bot_request_package`, and two new alert kinds, `package_requested` and `invoice_paid`. Documented in `docs/BOT_CONTRACT.md` section 8b. Migrations `20261221140000_packages` and `20261221150000_bot_packages`, tests `packages` and `bot_packages`.
- One fixed word list on every screen: booking, customer, staff member (and attendee / account holder where people book for others). The "Your words" box in Settings is gone; saved labels are untouched because the bot reads them.
- Wording fixes in permissions text, staff profiles and customer pages.
- Payment history is never lost: every payment is a permanent ledger row on its invoice (amount, method, date, who recorded it). Undoing a payment keeps the row, marked reversed with who and when, and paying again adds a new row. Each invoice shows its payment history, and the Payments page and CSV read the same ledger (reversed payments are listed but not counted). New table `invoice_payments` with test `invoice_payments`.
- Record payment is now a large panel below every unpaid invoice (and a button on each unpaid row in the list); the header button scrolls to it. Each payment can carry an optional reference (cash: the number on your own paper receipt; PayNow or bank: the transaction reference) and optional proof files (up to 5 photos, screenshots or PDFs, 5 MB each). Proofs sit in a private `payment-proofs` bucket that only the owner and admin can read, are shown in the invoice's payment history and on the Payments page, and cannot be changed or deleted once recorded.
- Part payments: an invoice can be paid in several payments (a deposit, then the rest). Record payment has an Amount received field (default: the whole balance); a smaller amount makes the invoice Partly paid with a balance due, and each payment can be undone on its own. The receipt lists every payment received and the balance. Package credits are given when it is fully paid. Only the business sets this up; customers never choose it. For the bot: `bot_my_invoices` gains `paid_cents` and `balance_cents`, and a new alert `invoice_part_paid`.
- Monthly payment plans: on an unpaid invoice, "Customer wants to pay monthly?" splits it into 2 to 24 equal monthly payments from a first due date. The invoice, its PDF and the list show the schedule and the next payment; Record payment starts at what is due next (with a link to pay the full balance instead); the PayNow QR is for the next payment; Overdue counts only the late instalments. The plan is locked after the first payment. For the bot: `bot_my_invoices` gains `next_due_cents` and `next_due_on`.
- Refunds: owner and admin can give money back on an invoice (any amount up to what is still held, how it was sent, why, date, optional reference) and can take back the lessons the customer has not used. A refund is its own permanent entry beside the payment, never an edit of it; a wrong one is reversed with a note and stays in the history. The invoice shows Refunded or Part refunded, the PDF and receipt show the refund, the Payments page lists refunds with net kept, and the CSV has refund rows. A payment cannot be undone while that would leave less held than was refunded. An invoice whose money was all refunded can be voided.
- Safety found by testing against common invoicing-software failures: the same payment keyed in twice (same reference, or same amount and method within 2 minutes) is refused; undoing a payment now needs a reason (mistake, refunded, cheque bounced, other with a note) kept with the payment for good, and shown in the history, the Payments page and the CSV; payments entered more than a week after the day paid are tagged "Entered late" and the CSV has a Recorded on column; invoices can never be deleted (void them), so numbers stay in order; the chat's service key can no longer write to invoices, payments, plans or package credits; the Invoices totals count every unpaid invoice and the whole month, and the Payments page reads by month, so the numbers stay right however many records there are.
- Records are kept: payments and invoices with payments cannot be deleted, even by a script, and a paid invoice cannot be flipped back by editing its status. Asking for a package several times at once in the chat now makes one invoice (found by the chaos run).
- Invoices shows what is billed and owed (unpaid, overdue, invoiced this month, time to get paid); money received lives only on Payments, so the two pages do not overlap. Reports calls its estimate "Value of attended bookings" so it is not mistaken for money received.
- Payments page (owner and admin): money received today, this week and this month, a split by method (PayNow, cash, bank transfer, card), every payment with its invoice and receipt, filter by month and method, and a CSV download for the accountant. It reads the paid invoices, so there is no database change and no bot impact.

## 21 Dec 2026: invoices and receipts (Rif)

- Owner and admin can create an invoice from a customer page (or Invoices > New invoice) with the customer's billing address, a reference, a due date and a discount. Numbered INV-0001, INV-0002 per business. No GST.
- Record a payment (how it was paid and when) to mark an invoice paid and create its receipt, REC-0001, REC-0002. Undo a payment, or void an unpaid invoice, from the invoice page.
- Download an invoice or receipt as an A4 PDF, or print it. Names in other scripts (for example Chinese) show as ? in the PDF only.
- The Invoices page holds what is printed on every invoice: UEN, business email, how to pay, terms and a closing line.
- New tables `invoices` and `invoice_items`, written only through `create_invoice` and `set_invoice_status`. Front desk and tutors cannot see them. Migration `20261221130000_invoices` and test `invoices`. Needs `db push` after merge. New dependency: `pdf-lib`.

## 20 Dec 2026: professional wording (Rif)

- Setup steps, custom fields ("boxes" are now "fields"), Today page prompts and bot status read more professionally. Wording only.

## 20 Dec 2026: tighter database permissions (Rif)

- Signed-in users and visitors keep only the table rights the dashboard uses. Staff can no longer edit or delete chat messages.
- New tables and functions are no longer granted to `anon` or `authenticated` automatically; grant them in the migration.
- Migration `20261220100000_tighten_grants` and test `tighten_grants`. Needs `db push` after merge.

## 20 Dec 2026: confirm pop-ups (Rif)

- Fixed: Remove on Team and access did nothing, because the confirm box was hidden under the card.
- Removing a member or document, cancelling a lesson or invite, deleting a FAQ question and disconnecting the bot now ask in a pop-up. Removing a document had no confirmation before.
- No database change.

## 20 Dec 2026: customer picker and empty screens (Rif)

- New booking: typing a saved customer's name fills in their student, phone and email.
- With only one person to book, they are picked already.
- Empty calendar lists what is still to set up; empty customer list has Add and Import buttons; working hours links to Team.
- No database change.

## 20 Dec 2026: customer page and side menu (Rif)

- Customer page: Call, WhatsApp and book buttons; students listed in the top card, with parent or adult student labelled; older history folded behind "Show more"; delete folded away.
- New booking from a customer page fills in their details.
- Side menu stays in place when a long page scrolls.
- No database change.

## 20 Dec 2026: front desk can book (Rif)

- Front desk can now book, move and cancel lessons. Before, the database let only the owner, admin and the lesson's own staff member.
- Migration `20261220090000_front_desk_bookings` and test `front_desk_bookings`. Needs `db push` after merge.

## 20 Dec 2026: phone layout and theme matching (Rif)

- **Phones:** the side menu folds into a Menu button; the activity log reads as a list; report periods fit one row.
- The customer list, add-customer page, import steps, tabs, service bars and selected cards now follow the business's theme.
- **Settings:** a short description per service, and subjects, levels and one line per staff member (shown in the bot only when ticked).
- **Bot and FAQ:** a bot status card with setup steps, answers shown as chat bubbles with topic signs instead of emojis, and quick-add questions.
- **All Settings screens:** one shared header and card layout.

## 20 Dec 2026: landing page with the 3D kopitiam (Jun Hong)

- The top of the page has the headline on the left and a moving 3D kopitiam on the right (below the buttons on phones). The chat demo is still right under it.
- The 23-second story: customers flood the boss with messages, the bot replies and books, the shelf fills up, a taken slot is refused and moved to a free one, then reminders go out.
- A teal line along the front edges of the shop floor fills up in four parts, one for each step of the story.
- A still picture shows first. It stays for visitors who prefer reduced motion, are saving data, or whose browser can't do 3D. The animation rests while off screen and has a pause button.
- **New headline:** "Less consulting, more kopi." It is also in the footer, where the cup in the logo has its handle back. "Bookings that sort themselves out" moved to the line under it.
- **How it works** now shows today's calendar: the week, the Kopi theme and the current menu. Free slots light up as the bot offers them, and the booking lands in the week.
- **Visitors can try the sample dashboard** once the demo has played: open Today and Calendar, open a lesson, and move the new booking to another free time. Nothing is saved or sent. Other buttons say they are in the full dashboard. The new booking, Today and the move buttons pulse until they are used. The demo now plays once instead of looping, with a Replay demo button. A bar on top of the dashboard says visitors can play with it from the start, and turns teal with "Your turn!" when the demo ends.
- **"Bookings don't stop when you close"** is now three cards, each with a problem and its fix. This replaces the Friday night timeline.
- The dashboard calendar's Month view opens much faster (it was rebuilding the date format thousands of times).
- Files are in `public/kopitiam/`, including a copy of three.js (MIT licence). Nothing new to install.

## 19 Dec 2026: dashboard themes (Jun Hong)

- One theme for every page: the header on Today and Calendar, panel titles, charts and the menu. Lists stay white, and red and amber keep their meaning.
- The owner picks it in **Settings > Theme**. The Theme button on the calendar goes there.
- The date box on Today says "Pick a date" until one is chosen.
- The side menu has a line between sections, darker headings, and an icon beside each page.
- The calendar has a coloured header with the dates, how many lessons are on screen and the busiest day. It uses the landing page colours and tile pattern by default.
- **Themes (owner only):** Kopi, Kopi O, Teh tarik, Peranakan, Pandan, Bandung, Blue pea, Plain, or the business's own colour. Lesson blocks can be bold (the default) or soft, and the tile pattern can be switched off. Everyone in the business sees the same look.
- Text on the header turns black or white, whichever reads better on the colour picked.
- Lessons that overlap in a chain no longer sit on top of each other, and soft blocks have an outline.
- Eight colours for people instead of four, so a fifth person no longer shares the first one's colour.
- Saved in `workspaces.settings.calendar_look`, next to the booking rules. No database change. The code is in `src/lib/calendar-look.ts`.

## 19 Dec 2026: full Today dashboard (Jun Hong)

- **Four main numbers** (lessons, turned up, new customers, value attended) for today, 7 days or 30 days, each against the period before. Today is compared with the same weekday last week. Front desk sees cancellations instead of money. If lessons aren't marked yet, the value says so instead of showing a false drop.
- **How full you are:** how much of the bookable time is taken, for each of the next 7 days. It uses working hours, extra hours, time off and closed days, like the bot does.
- **Worth knowing:** up to three plain sentences worked out from the bookings, such as the emptiest day coming up or a customer who keeps missing lessons. Each links to what to do. They only show when there is enough to go on.
- **Lessons each week** for the last 8 weeks. A group class counts as one lesson here; Reports counts each booking.
- **Waiting for your reply:** everyone who asked for a person and hasn't had an answer, longest wait first, with their last message and WhatsApp, Call and Open buttons. Someone leaves the list when a reply is logged in `messages`, or when staff hand the chat back to the bot. Replies sent on WhatsApp or by phone can't be seen by the database, so hand the chat back after those.
- **Order:** numbers, people waiting, then to-dos and today's lessons. The charts and tips come after those.
- **Trials to follow up:** people who came for a trial in the last 30 days and have booked nothing since. They leave the list once they book.
- **Pick a date:** the date box shows one day only, past or coming: its numbers against the same weekday the week before (clear the box to go back to the last 7 days), lessons, cancellations, enquiries, to-dos and the timeline. The link is `/dashboard?d=2026-12-17`. People waiting for a reply are left out, because that list is about now.
- **To do:** lessons booked on closed days, follow-ups due today or late, and one group of lessons to mark from the last 7 days.
- **Also:** today's lessons, today by tutor, new enquiries, and customers who came in the last 60 days with nothing booked next. Staff see only their own.
- **A business with no bookings yet** sees the setup steps instead of a page of zeros.
- The closed-day checks moved from the calendar page to `src/lib/hub.ts`, so both pages use the same ones. No database change.

## 19 Dec 2026: calmer calendar (Jun Hong)

- **Spacing on every dashboard page:** more room at the sides, wider gaps between cards and more padding inside them. The four numbers on Today are now separate cards. The sizes are `--side`, `--gap` and `--pad` in `app.css`, so they can be changed in one place.
- **Calendar:** softer grid lines, so the lessons stand out.
- **Fix:** tutor names in the Today schedule were out of line, because two styles shared the name `.person`.
- **Closed days** is now a dark "+ Closed days" button beside "+ New booking", with a count of the days coming up. It opens a panel on the right, like a new booking does. Closing or reopening a day keeps you in the view you were in.
- **Close part of a day:** Closed days now offers "All day" or "Part of the day" with a start and end time, for an early closing or a morning off. The closed hours show as a striped block. Database change: `20261219160000_closed_hours` (already on live).
- **Lessons on closed days:** if lessons are still booked while you are closed, the Closed days button shows a small red "!", and the panel lists them. Open one to move or cancel it, or press "Keep them". Keeping is remembered per device, so each person confirms for themselves.
- **Messages** on the calendar and in Settings ("Day closed", "Saved") have an x to dismiss them, and refreshing the page no longer brings them back.

## 19 Dec 2026: activity log (Rif)

- **Settings → Activity log** (owner and admin): who added, changed or deleted what, and when, with filters. Field names only, never their values.

## 19 Dec 2026: delete a customer (Rif)

- Owner and admin can delete a customer from their page by typing the name. Students, notes, messages and documents go too; past bookings stay for reports. Blocked while there are upcoming bookings.

## 19 Dec 2026: customers, reports and settings (Rif)

- **Customers** (was Contacts, now `/dashboard/customers`): tabs, search, filters and sorting; call, WhatsApp and copy buttons; a full add-customer page; import from a spreadsheet with a duplicate check; CSV download.
- **Reports** (new, owner and admin): totals against the period before, weekly trend, peak booking times, tutor scorecard, popular services, no-shows and cancellations.
- **Settings:** business details and wording, booking rules, FAQs, privacy contact.
- **Team and access:** clearer cards for what each role can do. **Menu** is grouped.
- `supabase/demo_data.sql`: made-up data for demos on a local database only.

## 19 Dec 2026: tests run on every pull request (Winston)

- The tests (every migration and the seed from scratch, then the app's type check and build) run from `.github/workflows/backend-tests.yml` on every pull request and every push to `main`. Before #5 they sat in a subfolder, where GitHub never runs them.

## 18 Dec 2026: business setup in Settings (Jun Hong, MAIN-5)

- **New Settings layout:** a menu on the left (Business, Services, Team, Working hours, Telegram bot) and one section on screen at a time. Add and edit forms open only when asked for. A progress bar and ticks show until all five are done.
- **Business name** shows large at the top left of every dashboard page, and the owner can change it. The Kopi Labs logo moved to the bottom of the menu.
- **"Who does what" is gone:** choose a person's services when editing that person. New businesses go straight to the setup steps after signing up.
- **Working hours** show as a short summary. To change them, tap the days, pick a start and end, and add a break if there is one. Days with other hours go in a second group.
- **Telegram bot:** the owner can connect, update or disconnect the business's own bot. The token is checked with Telegram and stored in the database's vault; it is never shown again. The bot's server still has to be switched on for it by Kopi Labs.
- **Working hours:** breaks in the day (for example 10am to 7pm with a break from 1pm to 3pm). Before, saving a split day lost the second block.
- **Services and tutors:** edit a service's name, length, price and trial setting; rename a tutor; add a price to a new service.
- **Calendar look:** the week and day views have bigger text, the time first on each lesson, today's column shaded, and fewer empty evening hours. Times read "9:00 am" everywhere.
- **Two week layouts** in the calendar: "By time" (the hour grid) or by person (one row each, with days off marked). A switch above the week picks one, and this device remembers it. It shows when a business has more than one person (not on phones).
- **Calendar filter:** pick more than one person at once (for example Adam and Jason). Click a name again to take it off; "All" shows everyone.
- **Calendar fixes from the final check:** all free times show when booking or moving (the list stopped at 60); moving a booking to another week takes you there; a wrong phone or email no longer wipes the form; bookings of someone hidden in Settings still show in Day view, in grey; and if bookings don't load, the page says so instead of looking empty.
- **Plan name** beside Owner or Admin at the bottom left. It reads the plan stored for the business: `starter` shows as Kopi-O, `growth` as Kopi, `pro` as Kopi Gao. Rif to confirm that matching.
- No database changes.

## 18 Dec 2026: backend and dashboard copied in (Jun Hong)

- Added `backend/`: a copy of `KopiLabs/KopiLabs-Backend` `main` at commit `59be24d` (database, bot docs and the dashboard in `backend/web`). The website in `public/` is unchanged.

## 18 Dec 2026: demo, sections and fixes (Jun Hong)

- **How it works demo.** The hero chat now looks like a real Telegram chat (header, bubbles, times, ticks, slot buttons, typing). A numbered stepper (Customer asks, Bot offers free slots, Booked and locked, Reminder goes out) lights up as it plays; click any step to replay it. Tabs are now Tuition, Music and Dance (salon, clinic and home services removed). Sample centre renamed to Owlet Learning Centre. Reminder buttons: "I'll be there" / "Change my slot".
- **Dashboard in the demo** now copies the real Kopi Hub layout (sidebar, four number cards, schedule) and the numbers go up as the booking happens.
- **Fixed:** the demo froze after switching browser tabs, and clicks then did nothing.
- **Businesses section** is now a grid of six cards with icons. Salons and fitness are marked "Coming later". Clinics and home services removed (PDPA).
- **"Two people, one slot" replaced** by "Bookings don't stop when you close": one Friday night in four moments (fees question at 9:40pm, trial ask, two parents on one slot, owner opens Kopi Hub next morning), each with "Usually" vs "With Kopi Hub".
- **Pricing colours:** option A. Recommended plan has the dark border and the only dark button; no teal in pricing. Buttons say "Ask about…" (no self sign-up yet). On phones the plans swipe sideways.
- **One main action:** every "Book a demo" button opens Telegram. TODO(team): it points to Jun Hong's own Telegram for now.
- **Wording:** "booking assistant in Telegram" instead of "Telegram booking bot"; names are always "Kopi Labs" and "Kopi Hub"; pilot industries only (tutors, teachers, coaches).
- Removed the "tutor or independent provider" card and the Privacy/Terms links (pages don't exist yet).
- Footer shows the signboard logo; the menu bar keeps the cup logo.
- Share preview image for Telegram/WhatsApp links (`public/assets/og-image.png`). Calculator sliders readable by screen readers; bigger tap targets on phones.

## 15 Dec 2026: first version (Jun Hong)

- Landing page built from the wireframe. Sections, in order: hero with live demo, who it's for, "two people, one slot" race, hours-saved calculator, "Today's menu" signboard, pricing, how to start, FAQ, final call to action, footer.
- Hero demo plays a sample booking for tuition, salon, clinic and home services (made-up names only).
- Pricing: three plans (Kopi-O S$79, Kopi S$149, Kopi Gao S$249 a month) with a Monthly / Yearly switch. Yearly shows the per-month price and a "20% off" badge. **Draft: prices and the yearly discount are not confirmed.**
- Colours changed to the original Kopi Labs kopitiam palette, one job per colour (see README).
- New Kopi bubble logo; PNG and SVG files in `public/assets/logo/`.
- Tried and dropped: a scroll-driven hero (overlapped on some screens) and a scrolling banner of business types.
