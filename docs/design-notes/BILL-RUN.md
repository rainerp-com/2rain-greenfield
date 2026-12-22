# BILL-RUN · Bills made each day without anyone having to remember, and sent to the customer

Design only: no code, migration or grant. Critical (money and access). Read on `packet/BATCH-254` `abe1ec436`, 2026-12-22. `P/` = `packages/postgres-provider/src/`, `M/` = `db/migrations/`, `R/` = `packages/runtime/src/`.

## In plain words, for the owner
You said a customer must be billed as soon as we know the 28-day price is the cheapest, and at least every 28 days. BILL-AT-CAP-1 works out **when** a bill is due and shows a "Ready to bill" list with one press. This note is about **who presses**.

Each price rule gets one setting, **Bills made each day**. It starts at **Off**, and you can go back to Off at any time.

| Setting | What the app does each morning | What is left for a person |
| --- | --- | --- |
| **Off** | Nothing | Press "Ready to bill" |
| **(a) Prepare** | Makes the draft invoice and puts it on "Ready to send" | Check it, issue it, send it |
| **(b) Prepare and issue** | Also issues it: it gets its number and is in the books | Send it |
| **(c) Prepare, issue and send** | Also emails it to the customer | Look at the ones that were stopped |
- Today nothing runs by itself in a signed-in company, the app cannot send email, and no page lets a customer simply open an invoice.
- **Useful first, with nothing running by itself:** a "Ready to send" list, where a person issues, downloads the PDF, and marks it sent (slice 1).
- (a), (b) and (c) each need your yes. The program's written rules say a person confirms each of these steps today, so the app will not do them until you change that.
- A bill the app cannot make is never skipped quietly. It stays on the list with the reason in words, and is tried again next morning. The questions for you are all in section 6.

## 1. What exists and what is missing
| Part | Today | Missing |
| --- | --- | --- |
| Daily calendar | Built: at most once per civil day, in the company's zone, with pause, resume, catch-up and retry (`R/schedule-work.ts:12`, `M/0143`, `M/0162`) | No kind of work, no form. Nothing registers it: `scheduleWorkRegistration` (`P/schedules.ts:252`) has no caller |
| Host | Demo only: `apps/api/src/composition-root.ts:282-292`. The signed-in worker runs clean-up sweeps (`apps/api/src/staff-main.ts:361,380`) | A schedule pass in the signed-in worker. ADR-0073:42-43 keeps scheduled work off outside the demo |
| Authority (SCHED-3a) | Designed, not built. The owner approved **who** on 2026-12-10: a robot account, on behalf of the person who set it up, with that person's current rights, stopping when they lose access (`packet/SCHEDULER-SHARED-DESIGN`, design read) | All of it. No `standing_authorities` in the code |
| A person's yes | Generate is `humanRequired` (`packages/customization/src/apply/billing-binding.ts:629`). Issue also needs a named human and a yes at most 15 minutes old, used once (`P/open-item-capability-executor.ts:764-770`, `M/0076:115`) | A yes that lasts. The SCHED-3a read (amendment 7) forbids a robot from meeting any human-required step, so **even (a) needs a ruling** |
| Never billed twice | Generate locks what is already charged before it reads (`P/billing-generate.ts:68-87`) | Nothing. Every level reuses it |
| Email | Building blocks: connections and sealed keys (`M/0150`), one guarded way out (`P/connector-transport.ts`), message threads (`M/0063`) | Section 3. No product code imports the transport, and real calls are demo-only (`:25`) |
| Customer page | A named contact with a passkey opens one published PDF (`apps/api/src/contact-http.ts:416`) | No invoice list or balance. Staff confirm each invitation with their own passkey, and it lasts at most 24 hours (`M/0116:55`) |

The brief cites ADR-0095 decisions 4 and 5. That ADR was never accepted (its own header). The same limit does bind, through the plan: no unattended high-risk autonomy (`:282`), and no confirmation-class call without a person before stage N5 (`:3398-3403`).

## 2. The setting
- **Where it lives.** A row beside the price rule, not in the published release, so Off works at once without publishing. Only an owner sets it, with their passkey for (b) and (c). The assistant may prepare the change; it never confirms it.
- **Several rules on one record type.** One Generate drafts them all onto one invoice (BILLING-MANY-1), so the lowest level among them applies, and the page says so.
- **Who acts and with whose rights.** The audit shows the robot as actor and the person who switched it on as the one it acts for. Each step checks, live, that person's rights ∩ the steps switched on ∩ one company. The robot has no role and no rights of its own.

| | (a) Prepare | (b) + Issue | (c) + Send |
| --- | --- | --- | --- |
| Step used | The existing Generate | The existing Issue | The one send path of section 3 |
| The human yes on record | The standing yes, for drafts only | A standing yes signed by the owner, who is recorded as approver of each invoice | The same, naming the send, the wording and the sender |
| Acts on | Records due by BILL-AT-CAP-1's rule | Only a draft this run made, at the exact revision it left. If a person touched it, a person issues it | Only an invoice (b) issued, to the billing address stored on the customer |
| Also held back | – | Invoices above the owner's amount limit | A customer with no address, or who asked not to be emailed |

**What stops it, and what a person sees.** Every refusal is one line on "Ready to send": customer, record, amount if known, reason, since when, what to do.

| Cause | Result |
| --- | --- |
| The person lost a right or left | The whole run pauses; owners are told. It never restarts by itself: an owner switches it on again under their own name |
| Price missing, or the record changed | Nothing drafted for that record, in Generate's own words. Others go on. Tried again next day |
| Accounting period closed | Issue refuses (`ledger.closedBooks`). The draft stays. The date is never moved by the app |
| Price rule changed (new version) | (b) and (c) fall back to (a) until the owner says yes again. A new price amount alone does not, because a person approved it |
| No billing address, bounce or provider refusal | The invoice stays issued, marked "Not sent: …" |
| Run missed or worker off | The page says so. The next run bills everything due, once: what is due is worked out from the record, not from the missed day |

**Never a second invoice** (second run, restart or two workers), four independent guards:
1. One run per schedule and day, one item per run, record and step: both are primary keys. One worker holds an item, by lease.
2. The charge lock: a second Generate finds the first one's lines and drafts nothing. This holds across days and against a person pressing.
3. Issue names the draft's exact revision, and its request key comes from the **invoice**, not the day. A crash after commit finds its receipt.
4. One first send per invoice, by unique key. If the provider's answer is lost, the send is held for a person and never repeated blindly.

- Build note: `scheduleIdempotencyKey` returns 64 hex characters but the gateway accepts only a UUID (`R/semantic-operation-gateway.ts:2904`). Derive one.

- **Stopping at once.** One **Stop** press, for any owner, ends the standing yes; the database then refuses the next write. Pausing the schedule is not enough: a running worker may finish (`M/0162:344-362`), and only the person who saved it may pause it (`schedule_own`). A write already in progress completes. Queued emails are cancelled; one already handed to the provider cannot be recalled.
- **Putting an issued one right.** Use the existing Void or credit; nothing is deleted. **Danger found:** Void frees the charges, so the next morning's run would bill the same mistake again. So voiding, crediting or archiving a run's invoice puts that record on **hold** until a person presses "Bill this again". A corrected invoice for something already sent is sent by a person.
- **Timing.** The calendar runs once a day, so a price reached at 14:00 is billed next morning, and a period that ends at 10:00 on day 28 is billed on day 29. A person can press sooner (question 5).

## 3. Sending: a link or an email with the file
| | Link to the invoice | Email with the PDF |
| --- | --- | --- |
| Customer does | Registers a passkey, opens it within 24 hours | Opens the email |
| Works unattended | No: staff passkey for each invitation. And the link still needs a message to carry it | Yes, once built and allowed |
| Privacy | Can be withdrawn, and each opening is recorded | Cannot be withdrawn |

**Recommended:** email with the PDF. Keep the link for sensitive papers. A lasting customer page is a separate identity decision, not part of this.

**Missing for email**, all generic and already designed in ADR-0080 and ADR-0088:
1. A typed email field, a billing contact on the customer, and a "do not email" record. No typed email field exists today.
2. The message: exact text, recipient, file version, and its states (prepared, approved, sent, failed, bounced).
3. The approval that a send uses up (SIGNIN-1 slice 2b, closed until 2 exists).
4. The `email.send` connector, the worker process that runs it, the route that receives delivery and bounce notices, a key store for a signed-in company, and lifting the demo-only lock.

**The owner supplies:** an account with a mail provider, a sending domain with its DNS entries, and the sender name and reply address. The key is entered once on a company connection page (to be built, slice 9) and sealed there. It is never typed into chat, a file in git or a prompt. ADR-0080:271 names a first provider; this note does not adopt it. The contract is provider-neutral and the choice is question 7.

**Tests never send.** They use the recorded fake, which throws on anything it does not know (`P/connector-transport.ts:639`), made-up addresses and no key. The live path refuses under CI. Each send slice adds a red control for this.

## 4. The generic part
The smallest shared block is **"every day, for each record where X is due, do Y"**: a schedule (exists), a registered *due* reader (X), an existing operation (Y), and **one new table of items**, one row per run, record and step, with state, reason and result.
- The items are needed because a pass has 5 seconds and an occurrence fails after three expired leases (`R/schedule-work.ts:429`, `M/0143:267`). So the run only lists what is due; each record is then its own short transaction, and one failure cannot block the rest.
- SCHED-3a must accept a live **item** lease as proof of work, not only an occurrence lease.
- Billing is the first X and Y, for any record type with a price rule. A later "remind", "raise a work order" or "reorder" adds a reader and names an operation: no new table, worker or authority. Nothing in the block names an industry.

## 5. Slices (each at most a day, in order)
| # | Slice | Migration | Grant | Owner's yes |
| --- | --- | --- | --- | --- |
| 1 | **READY-TO-SEND**: list of drafts and issued-not-sent; Issue, PDF, "Mark as sent" (how, when, to whom); warns when a record is over 28 days unbilled. After BILL-AT-CAP-1 | 1: sent facts, append-only | None new: who may issue may mark | None |
| 2 | **SCHED-3a**: robot account, standing authority, live check, Stop for any owner | 1, Critical | Function execute only | Given 2026-12-10 |
| 3 | **DAILY-STEP**: items table, drain, missed-run notice, in the signed-in worker; test-only step | 1, Critical | Worker: execute on item functions | Q1 |
| 4 | **BILL-RUN-A**: the setting at (a), hold after void, reasons on the list | 1: standing yes for drafts, hold | None new for people | Q2 |
| 5 | **BILL-RUN-B**: signed standing yes for Issue, amount limit, fall back to (a) | 1, Critical: second way to approve Issue | Approval role: execute | Q3, Q4 |
| 6 | **SEND-ADDRESS**: email field, billing contact, do-not-email | 1 | New: may see and edit the address | Q6 |
| 7 | **SEND-MESSAGE**: message, revisions, preview | 1, Critical | New: may prepare an email | Q6 |
| 8 | **SEND-PRESS**: a person approves one send by passkey; fake provider only | 1, Critical | New: may send | Q6 |
| 9 | **SEND-LIVE**: chosen provider, worker process, bounces, key store | Likely 1 | Connector worker: execute | Q7 |
| 10 | **BILL-RUN-C**: unattended send | 1, Critical | None new for people | Q8 |

Slices 6 and 7 can run beside 2 to 5. Controls owed: one invoice after two workers, a crash and a second day; a revoked run cannot write; a touched draft is not issued; a voided invoice is not billed again; another company's record is never listed; no send from a test.

## 6. Questions for the owner
| | Question | Recommendation |
| --- | --- | --- |
| Q1 | May scheduled work run in the real signed-in app, not only the demo? | Yes, once slice 2 has been reviewed |
| Q2 | May the app make **draft** invoices with nobody pressing? This is an exception, for drafts only, to "a person confirms" | Yes. A draft is not in the books and can be archived |
| Q3 | May the app **issue** invoices, with you recorded as approver? This changes the plan and the "no robot approval" rule | Not yet. Run (a) for one full billing cycle, then decide |
| Q4 | If yes to Q3: an amount above which a person must issue? | Yes. You choose the figure; there is no default |
| Q5 | Is "the next morning" soon enough, including after day 28? What time? | Yes, early morning, company time. Hourly would need a change to the calendar |
| Q6 | May staff send invoices by email from the app, and who? | Yes; at first only people who may issue invoices |
| Q7 | Which mail provider, and who opens the account? | Yours to choose. Needs: safe repeat of a send, bounce notices, data location you accept. Ask your lawyer about customer data leaving Canada |
| Q8 | May the app **send** with nobody pressing? ADR-0088 (line 3) says a person approves every send | Not yet. Decide after a month of sends by press with few bounces |
