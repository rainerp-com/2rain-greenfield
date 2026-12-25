# LINK-DAYS-1 — a link that asks for a yes or no may stay open up to 14 days

<<<<<<< HEAD
Status: BUILDING (code complete; gates running)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51684533364
=======
Status: BUILT (round 2; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
>>>>>>> 89ec20463
Branch `packet/LINK-DAYS-1` from `origin/main` `28e63b0b0`. Critical by content: access from outside. Design accepted with five rulings (D1 to D5, all built), code accepted at `f377adb47`; round 2 does the review's seven points (`claude/review-LINK-DAYS-1`).

## What a company gets
- On the Customize form of a link with the two answers: "Keep it open for days instead (1 to 14)". Empty until the company fills it in; without it a link lasts its hours, 24 at most. A link only to look at, to send files or to sign keeps 24 hours.
- "Estimate" is not a word in the code: it is any record whose customer can approve or decline it.
- The approver reads the days, what the company risks (the customer can accept the amount as it was sent until the last day; whoever holds the unlocked device while the page is open can answer until midnight), and what ends the link early.

## How it works
1. **The life** is `maximumLifetimeHours`, now up to 336 in whole days, for the purpose `decide` only: the builder, the apply step, the compiler and the database each refuse it elsewhere. Elapsed hours, so a clock change moves nothing. No new field; a stored design keeps its bytes. Reader 220 (given at the join).
2. **D1, the same passkey.** A browser's page lives 24 hours at most. The same invitation opens again with the same passkey of the same person, as often as needed, until the link ends or is answered. Opening it again ends the page that was open before. All other links still open once.
3. **D2.** An answer has no time limit on the passkey today, so on a later day (the company's time zone) it needs that day's passkey: the page says to open the link in the message again.
4. **D3.** Every change published in Customize ends all open customer links, as before. New: the approver reads how many (Customize, Roll back, and Decisions, beside what is signed and not in it). "Links to send again" is named there only when a link of days is among them. The list of the record type, opened for one company, shows "Links to send again" with one button for each record. It opens the staff page for that link, filled in; the sender reviews and confirms there. A record that changed since asks for a new document first. Nothing is sent by itself.
5. **D4.** "This has changed ..., a new link follows" is told only on that person's open page, only while the record still waits; never what changed. An answer to the old amount is refused by the check that was there before (0264).
6. **D5.** The page says until which day and hour it is open, with the company's time zone.
7. **Overtaken.** Sending a link of days withdraws the earlier open one of the same record and person, with the usual event. Two contacts of one record can each hold one; the first answer counts. An answered one keeps its receipt page.
8. **Like an address that never existed.** For a link of days that is withdrawn, answered, overtaken or past its time, no passkey prompt starts and the answer is byte for byte that of an invented address. Answer time was not measured. A link of up to 24 hours prompts and refuses afterwards, as before. A prompt also still starts for a link of days whose passkey was recovered or whose contact was changed; it is refused afterwards. A try on an ended link of days leaves no `refuse` event, since nothing starts.
9. **Closed in the real sign-in:** a set with such a link waits, in the worker and in SQL; no name opens it.

## What changes for links of up to 24 hours
Their life, their one opening and their answers stay. A customer who may approve or decline now also reads "This has changed ..." in place of "unavailable" (the call answers 409 in place of 403), and pressing the used invitation on the same device returns to the page that is still open there.

## What a stolen or forwarded invitation can do
It shows a passkey prompt while the link is open: no name, record or amount. Its holder can use up the eight attempts in 15 minutes that are counted for each link, and so keep the customer out for as long as they go on; that is as before, now for up to 14 days. Withdrawing it and sending a new link ends that. It opens only with the enrolled passkey of that one person. Whoever holds the person's unlocked device while a page is open can read that document, and can answer until midnight; after 24 hours the page is gone. Withdrawing the link ends all of it at once.

## Rights
No right of a person changes. Two new read functions are given to service logins that already serve these pages: the count (`open_customer_link_count`, two numbers only) and the list (`contact_links_ended`, which asks for each record whether this person may send that link).

## Numbers and shared files
- Migration 0295, given at the join in BATCH-269. It replaces `contact_task` (0116) and `staff_part_waits` (0294, with PREPAID-SPREAD-1's clause), and the index of the single redemption (0116). Three older controls point at it now: `x14-one-redemption`, `x14-task-address`, `batch-268-price-kind-open-in-sql`.
- `company-rule-pins.json`: customer B's release, form offers, prompt and approver's text are the same bytes. Of all kinds only `declareCustomerLink` differs in the assistant's description: `maximumLifetimeDays` (1 to 14) and one sentence about it.
- Pair list: `paper.decideDays`, all orders answered; its 72 refusals are word for word those of the 24-hour answer link.

## Controls (`test/evidence/LINK-DAYS-1.expected-red.json`, 16; each run red and restored here)
- Money: `link-days-old-amount`.
- Who and how long: `link-days-elapsed-hours`, `-other-links-24h`, `-session-one-day`, `-one-page`, `-passkey-of-the-day`, `-company-zone`, `-overtaken`, `-answered-kept`, `-dead-like-never`, `-moved-on-is-not-changed`.
- Rights and the closed door: `link-days-list-asks-the-right`, `-closed-in-sql`, `-closed-in-worker`, `-builder`, `-compiler`.
- The older three that point at 0294 now: run red and restored too.
- Two of them taught something. The first test of the spring clock change used Edmonton and proved nothing: Alberta no longer changes its clocks, so it is Toronto now. And the control tool turns two dollar signs of a replacement into one, so no replacement here holds them.

## Gates (cloud sandbox, Node 22.22.2, PostgreSQL 16, the machine's Chromium)
- `customer-link-days` 10/0: the company chooses 14 days by clicking and the approver's words; a customer's journey with a passkey on the phone page; days 13, 14 and 15 over the clock change of 14 March 2027 in Toronto; the changed estimate; dead links byte for byte like an invented one; opening again; the company's midnight; the walls; the list. The staff step that issues a link is called, not clicked; `customer-link-browser` clicks it for the same page.
- The other files that touch these links, passed/failed: `customer-link-browser` 1/0, `-views` 1/0, `-decisions` 30/0, `-uploads` 1/0, `contract-signatures`, `contract-sign-browser`, `invoice-words-link`, `booking-edges-customer`, `hold-edit-customer-decide`, `signed-move`, `signature-slot-consent-floor`, `staff-finished-goods-closed`, `staff-open-kinds`, `request-runtime-view`, `staff-signin`, `staff-second-approver`: all green. Most ran on the round 1 code; round 2 changed only the count, the list, words and tests.
- Unit: 16 files, 208/0; `part-pairs-1` to `-6` 815/0. Typecheck, eslint, prettier, `regen-shared --check`, `check:schema` and expected-red validation (all manifests) clean. Architecture: green but for six cases that fail on `main` in this machine too (they need real Docker or a user who is not root).
- **Not run:** full CI; the Decisions page's new line in a browser (its read is tested with that service's own login).

## Test it yourself (about five minutes)
1. In Customize, "Documents and reports", find the form of a document with an Approve and a Decline action. Choose both, type 14 under "Keep it open for days instead", press Review customer link. Read what the approver reads.
2. Leave both actions on "Read only" and type 14: it is refused in words.
3. With a link open, draft any other change and press Approve: the page says how many links end. After "Activate now", the list of that record type shows "Links to send again".

## Follow-ups
- Clean-up of expired links, their sessions and prompts (named by the brief; nothing is deleted here).
- **An edit of the company's own record** (its name, for one) ends every open approve-or-decline link of that company: the check has always included it. The approver of a link reads it. The office is not told before it saves that edit: a record's edit form has no step between Save and the change, so it needs one, with the number of links as `linkSetDisclosure` gives it. That is more than a small change.
- "Links to send again" does not list links of up to 24 hours, links ended by a changed record, or links whose design was taken off or rolled back.
- That list takes the share locks a print of each listed record takes, so it waits while someone saves a line of it.
- A person with two open links on one device sees one page at a time (one cookie); the other opens again with its invitation.
