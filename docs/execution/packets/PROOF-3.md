# PROOF-3 — one company, one database, one long run: what the scenarios of PROOF-2 left untried

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/PROOF-3` from `packet/BATCH-274` 2d55460ef. Tests and records only: no product file, migration, reader, role, permission, account or tax rule. No question for the owner. Code review ACCEPT at `fed57069a`; joined in BATCH-275.

## What was run
- **One company** that repairs, hires out and builds, from blank, by 59 drafts of Customize's own forms, saved, approved and made live in two changes and one rule (`proof3-company.ts`). Then its days, one after the other, by the presses of its pages: `proof3-long-run`. Since batch 286 three files, each with the company its own days need: `proof3-long-run`, `proof3-section-run`, `proof3-hire-run`.
- **What a form refuses or lacks**, on small designs without a database: `proof3-refusals`.
- **The rows batch 274 cures:** `proof3-cured`, and `proof2-make-plan` for the fixed day. `PROOF-2-list.md` is put right: HIRE S40, S43 and REPAIR S18 pass whole; S27 is wrong today; nine rows say more.

## Every step
| Step | Result | Figure, or the words |
|---|---|---|
| (a) office: a new price and a new cost of an hour | right | both denied; the job still bills 1 h at 64.00 and costs 30.00 |
| (a) technician: refuses an estimate, changes hours and a line of a completed job | right | all denied, also sent by hand; the estimate stays Draft |
| (a) office changes that job | right | 2 x 20.00 for 2 x 18.00; bill 40.00 + 64.00 = 104.00 |
| (b) sale: on hold, not active, may only hire | right | written, not opened, in the owner's words; the box off, it opens |
| (c) two of a ready-made section | right | crew 2, days 3, Saw 1, 8.00 h, kit 4 and 16, outside cost 102.00 |
| (c) its kit in a job | right, **prices a gap** | 1 held, 3 and 16 “still to order”; ordered and arrived: 4 and 16 held. No price comes with the kit (1) |
| (c) an extra without price, without work | **gap** | both sent for a yes. The owner can add a rule on the price; “has a task” cannot be asked (2) |
| (d) priority, pinned, two on one day | right | A 8 / A 4, C 4 / B 6, D 2 / D 2; C 2 days to spare, D 0 |
| (d) finished, opened again | right | 8 h, 5 clocked: 3, 0, 3 |
| (d) “slipped” | right for a fixed day, **gap** for “not before” | “Its fixed date has passed”; a passed “not before” says nothing (3) |
| (e) clock on a job with tasks | **gap** | it starts on the job, 15.00 for half an hour; nobody asks for the task (4) |
| (f) agree a hire: a check opens | **wrong** | one check, with its hire and without the pump, also once it is held and out (5) |
| (f) unsigned, it goes out | right, **a gap in words** | stock 2/1; the page does not say that nobody signed (6) |
| (g) report, then the office | right | “Rent stops” by the report, “Customer pays on” typed over; the report stays |
| (g) exchange, same kind | right | 2/1, the first in its check |
| (g) exchange, another kind, a reason | **wrong** | a Large for a Small is taken; no reason is asked (7) |
| (g) its delivery and collection jobs | **gap** | none (8) |
| (h) back; photos asked | right, **a gap in the form** | 3/0; place for 2 photos; in order without one, unless a rule asks: the service takes it, the form lists no photo (9) |
| (h) put right to the second yard | **wrong** | “Kept at” of a saved pump cannot change; a transfer by hand: INVENTORY_STOCK_ACCOUNTING_INCOMPLETE; 0 and 3, expected 1 and 2 (10) |
| (i) 2.5 x 40.00 | right | 100.00 worked out and billed |
| (i) less 10 % with tax | right | 200.00: 180.00 + 9.00 = 189.00 |
| (i) sections to their own account | right | 600.00 on 4500, on a bill of their own kind; in shares not offered on a bill of two accounts (11), offered since CREDIT-LINE-ACCOUNT-1 |
| (i) a bill with two accounts lowered | **wrong** | 30.00 + 15.00: 45.00 all off 4000; expected 30.00 off 4000, 15.00 off 4500 (12). Cured by CREDIT-LINE-ACCOUNT-1: right now |
| (i) the link to read | right for 24 h, **gap** | the link is taken; for days it is refused (13) |
| HIRE S40 | right | 600.00 + 330.00 = 930.00 on one invoice; 1/2, 2/1, 3/0; void, again once |
| HIRE S5 days to pay | right | 1 July: 31 July (30 days); 5 July: 19 July (14 days) |
| HIRE S19, S25 linked job | right | made 8 August, moved to the 10th, called off, taken up again, never two |
| MAKE 21 the fixed day | right as PLAN-DATES-1 decides | the later day stands, five days late, and it is said |

## The smallest generic part that cures each
Wrong:
- **(5)** An opened record copies the booked thing at the press only. Let “opens” also run on Hold or Confirm of a booking, or fill the empty link of what was opened when the booking is made.
- **(7)** One optional choice on “can be exchanged”: only for one with the same value in a chosen link (its kind), and a reason that must be typed. Asked by the step itself, so every door asks it.
- **(10)** Two parts: a transfer gets the neutral entry in the books that a hand-over already writes (UNIT-STOCK-2); and a link of the owner's own that an edit form may change, for “Kept at” first.
- **(12)** The credit line by line (CREDIT-PART-1) for an invoice whose lines choose their account: each credit line takes the account of the line it lowers. Until then the credit against one account should say so when the bill has two.
- **A yes/no that starts from another record** ends in an error of the program (“Cannot read properties of undefined”), though the form offers it: `starting-value-offers.ts` adds the kind `boolean`, the field form knows `yesNo`. One word.

Gaps:
- (1) a fill that copies an amount where both records have the same currency; (2) the count “has at least one line” for a move; (3) a mark where “not before” has passed and nothing began; (4) a choice “time goes on its tasks while one is open”; (6) one sentence at Hand over while a signature place is empty; (8) RECORD-FOLLOWS-1 for an exchange, one job each way; (9) the photo fields in the form of a rule; (11) shares are tried without an account: ask it as for a whole line; (13) LINK-DAYS-1 for a link to read, the owner's decision.
- One application holds 55 record types of the owner's own (“modules count must not exceed 64”) and 4 MiB of design, of which the shipped part is most. All of PROOF-2's three designs together did not fit (`CANON_LIMIT_NORMALIZED_BYTES`). Since APP-SIZE-1 about 150 fit, and 7,667,712 bytes.

## Set up by the test, not by an owner
The clocks of bookings and of time; which person a signed-in user is; the two roles are taken by the form of a role, and given to the demo's second person as rows, one after the other, with the three rights that open the program. A rule goes live alone and takes as long to approve as the company (1 to 2 minutes here), so the three reasons of (b) are one rule with one sentence. Helpers changed: `proof-world.ts` sends more than 100 members as two changes and leaves button IDs to the service; `stocked` can take bought pumps.

## Controls
None new: no protection was added. The rights of (a), the single bill of S40 and the follower are held by the controls of PROOF-2, SEVERAL-UNITS-1 and RECORD-FOLLOWS-1.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8)
- PostgreSQL, 0 failed: `proof3-long-run` 21, twice (831 and 877 s, 671 MB of its 1,024), `proof3-cured` 4 (326 s), `proof2-make-plan` 10, `proof-hire-stock` 21. A first run of the long one had two red, one of them only the outer test: it expected a transfer to go through (10).
- Unit: `proof3-refusals` 9, `proof2-refusals` and `proof-refusals` 6. Typecheck, production build, eslint, prettier, `regen-shared --check`, `pack --check`, expected-red `validate` (7,758): green. Shards provisional (the batch packs them).
- `repository-hygiene` 12 of 13; red only `matrix lock and legacy-process waits fail busy at their bounded deadline` (needs Docker), for the orchestrator to run.

## Not verified
Hosted CI; the pages by clicking (a press here is the operation its page sends); saving the two roles through the service in the last form of the test; a customer really opening the link, and its PDF (this company has no file scanner); a photo really taken; the exchange back; the outside work of (c) beyond its cost. The other PROOF files that use the two changed helpers were not run again.

## Filed
The right to clock is called “Clock in on Jobss” in the stored design (its form shows “Jobs”).

## Test it yourself
1. Customize: a field “yes/no” on two linked records, then “It starts as” from one to the other: an error, no sentence.
2. Bill 100.00 to Revenue and 50.00 to Other income, credit 30.00 and 15.00: the trial balance shows 45.00 off Revenue.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/proof3-long-run.test.ts` (15 minutes).
