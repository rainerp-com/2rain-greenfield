# BATCH-264 — two journal entries in one press and their undo, a second bill button, a billed charge that stays, percentages billed with an early 28 days

Status: BUILT (all pieces joined; first full CI on 4203ad9ce: 336 jobs green, 4 red of one cause, cured after it; the final head's own full run must be green before the queue)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51490789579
Branch `packet/BATCH-264` from `origin/packet/BATCH-263` `fe176fb12`; the finished records of 3 to 5 and BATCH-263 `0e71c4137` came after. Integrator lane: no new feature. Critical by content: the posting kernel, money that is billed, one workflow file.

## Merges, each its own commit
1. LEDGER-ENTRIES-1 `4e26e9f7d`. 2. LEDGER-ENTRIES-2 `e838c1f83`. 3. MANY-MAKERS-1 `70aa142bb` = `80afd3c7b` "migrations joined". 4. BILLED-CHARGE-1 `3ab6bf574`. 5. FEE-28-1 `e2ea586cf` = `f8524433b` "all five pieces joined"; its record `25cdc30fa` after it.

## Numbers
- **Migrations.** 0272 ledger_entry_plans, 0273 ledger_mirror_plans, 0274 docgen_raised_apart (0272 in its lane), 0275 billed_whole_once (0273 in its lane). 4 and 5 bring none. Looked at by hand: `ledger_entry_planned` is made in 0272 and replaced in 0273, no other function stands in two of the four; `ledger_write_entry` starts from 0210, `open_item_supply_lines` from 0262, the three of the once-store from 0160, each the last one on this branch. The snapshot was right in content (compared without order: equal), but its two `attest_booking_approval` stood in the order of the sandbox's locale, which the lane did not notice; it is made anew on GitHub's image. The full-replay snapshot made anew: no difference. Next free: 0276.
- **Readers.** BILLING_REACHED_PERCENTAGE 196, DOCGEN_PER_LINKED 199; 194, 195, 197 and 198 are other lanes'. `line-host.test.ts` lists 191, 192, 193, 196, 199.
- **Shards.** 304 shards (152 in each of the two jobs), 704 files, packed from scratch. The recorded seconds fill 303 shards of 480 s, so no packing gets down to the 301 that one download per last digit allows (above it 33 suites end in 2). FEE-28-1's cure is taken: that download is two, by the digit before it; the limit of 32 and its test are untouched. This changes `.github/workflows/ci.yml`: a Critical read before the queue.
- Tables 331, CLASSIFIED 1869.

## Joined by meaning
- **`openDraftsOf`** was changed by both sides: LEDGER-ENTRIES-1 moved its query into `draftedRows`, which its plan of locks reads too; MANY-MAKERS-1 made the query a cheaper one of drafts only. `draftedRows` now holds the cheaper one, so a press and the plan look for the same drafts.
- Every other source file merged without a conflict and was read: `step-locks.ts` has both the plan's named rows and the shared draft key, and the key is taken with the other keys, before the rows and the plan.
- Shared lists (`ci.yml`, `package.json`, `run-matrix.sh`, producers, inventory, classified) are regenerated, never merged by hand.

## Binding notes, answered
- **LEDGER-ENTRIES-1.** Its small rest was done in its lane. 0272 stays, 0273 behind it.
- **LEDGER-ENTRIES-2, small points.** 1: the header of `entry-plan.ts` says that the door checks nothing with fewer than two entries, and what then happens. 2: the sentence about locks is true now, there, in the guarantees and in the record of LEDGER-ENTRIES-1: a stale line taken off the open draft can be waited for, and the key of a source line billed whole (0262); beside somebody who has one the database ends one of the two and nothing is written. 3: `mirror-undo-merged`: a unit is sold, its part merged into another by a person's own preview and yes, and one press voids the invoice and puts the unit into the part that stayed, both entries posted today. 4: said in the header (INVENTORY_POSTING_STORAGE_REJECTED is what a caller sees that forgot the door).
- **MANY-MAKERS-1.** **After installing, run `platform.open_item_billed_twice` once for each company**: it lists the lines that stand on two bills from before 0275; it changes nothing. Note a (a line moved to another record would get an untrue sentence): no way to move a line was found by the reviewer; listed. EVERY-LINKED-1's own migration replaces both functions of 0275 and must be numbered behind it.
- **BILLED-CHARGE-1.** S1 and S2 are in its tip. The open door stays open: a customer's answer on a link moves a stage in SQL. For the owner: a stage that comes after billing ("Closed") must be named in Collect too.
- **FEE-28-1.** Its three points are in its tip; its record is final.
- **`priced-supply`, red since MANY-MAKERS-1, as EVERY-LINKED-1 saw it: the test was out of date, by a ruled change, and its lane has put it right (`369d6ddef`, in this branch).** The rule that changed is claim 3 of MANY-MAKERS-1: a line billed whole stands on one bill, of whatever type. The fixture billed one table onto two types of invoice. It now shows the refusal for the same line and bills the second type from another order; its older buttons stand as recorded before the rule. No amount in it changed. Run right after that join: 4 passed, 0 failed.
- **The general rule (nothing stricter for a recorded change), each piece looked at.** LEDGER-ENTRIES-1 and -2: no compile check, a warning only. MANY-MAKERS-1: the refusal of a second type of invoice is asked only of the change being saved (`probe`, the draft), never of a recorded one; what it refuses beside an existing button had the same IDs before and was refused then. BILLED-CHARGE-1: nothing in compiler or Customize. FEE-28-1 accepts more; what it refuses is about a rule no design could hold.

## The run no piece could make: `charges-together`
One hire, one customer, four ways onto one type of invoice. Day 100, week 400, 28 days 1,000, 12 % and 2 %.
- Day 18: 1,000.00 + 120.00 + 20.00, and the customer's charge of 1.5 x 100.00 collected onto that draft: **1,290.00**. The two buttons for lines share one other draft: 270.00 + 40.00 + 15.50 = **325.50**. All pressed twice more: nothing new. Issued: the books hold 1,615.50.
- A line and the charge changed or archived after Issue: refused, the charge with the number of its invoice; a note is saved.
- Both voided (books 0.00), the cost made 41.00 and the rate 110.00, pressed in the other order: **1,305.00** and **326.50**, once.
- Back on day 30: 200.00 + 24.00 + 4.00 = **228.00**, nothing else; the books hold 1,859.50. `open_item_billed_twice` is empty throughout.
- **The join review's example**, another customer without the second percentage, the charge on an invoice of its own: 1,120.00 + 325.50 + 150.00 = **1,595.50** issued; a second press adds nothing; the charge and the hours line changed or archived: refused. Return corrected to 9 days: "Billed 448.00 (with its percentages) more". Voided and billed again: 672.00 + 415.50 + 180.00 = **1,267.50**.

## Gates
- **The lane's own, in its sandbox** (Node 22.22.2, PostgreSQL 16 through `fake-docker.sh`), on this code; between the runs only a comment, tests, tags and records changed. Typecheck, the production build, eslint and prettier on touched files, `regen-shared --check`, boundaries, app release: clean.
  - PostgreSQL and browser: 101 files, 746 tests, 0 failed: every file the pieces brought or changed, `charges-together`, `mirror-undo-merged`, all `step-*`, `return-credit*`, `docgen-*`, `invoice-words*`, `bill-at-cap*`, `bill-taken*` and `three-in-one-*`, `has-now-finish`, and most of the ledger and `line-stock-hold` files. Three failed at first from the machine alone and passed when it was less busy: both `many-makers-clicks*` (a click waited 20 s), `bill-at-cap-late` (ended for memory).
  - Unit: all files. `language-conformance-ledger` (ended for memory) and `logistics-discovery` (a 90 s limit) passed when run again; `compile-perf-combined` ran apart. Integration 475 and compiler 237 tests, 0 failed.
  - Architecture: 420 passed, 6 failed, the same six as BATCH-263 records (a real Docker, a user who is not root).
  - `batch-264-charge-beside-rent-changes` red for its declared reason and restored.
- First full run https://github.com/rainerp-com/2rain-greenfield/actions/runs/51490789579 on 4203ad9ce: 336 jobs green. Red: shards 1, 59, 276 and 285, each only "physical schema differs from schema.snapshot.json", and with them the two summary jobs. Cause: the order named under Numbers, no difference in the database.
- After the cure, on GitHub's image locally: `check:schema` PASS (275 migrations applied and verified); `expected-red validate` OK.
- The final head runs in full once more in its pull request (364); only that run counts for the queue, and it is named in a comment there.

## Controls for GitHub (80 new, 1 of this record, 63 re-pointed)
- Run https://github.com/rainerp-com/2rain-greenfield/actions/runs/51491586243 on 4203ad9ce, 144 controls; the result is named in the pull request before the queue.
- `ci9-shard-estimate-table-drift` failed there for another reason than the declared one: since the matrix is in two jobs the test says "the two PostgreSQL matrices together do not hold every shard once". The control names that sentence now; red and restored locally.

## Listed
- Issue by hand of a draft whose line stood on two bills from before 0275, beside a list that bills that very line: the database ends one of the two ("try again"), nothing is written. No company has such a line before the first install.
- Lines refused after Issue do not name their invoice ("This line is on an issued invoice; ..."), a collected charge does. Older words, not changed here.
- What each piece's own record lists as open.

## Not verified
- In the lane: the other controls (GitHub's), and `billing-*`, `charge-so-far*`, `early-out*`, `rate-*` files but three; FEE-28-1's lane ran those that touch it, and the full run holds them all.
- No browser walk of a press with two entries: it is covered by PostgreSQL tests and the page tests.

## For the owner, two sentences each
- **Two entries in one press.** A company that keeps its stock in the books can now take parts at their cost and issue the invoice with one press. Both are posted or neither, and nobody else posts in that company for the moment it takes.
- **And back.** The base for undoing such a press in one go is there: the invoice is voided and the goods come back on the same day, or nothing happens. There is no button for it yet.
- **A second button.** A job can bill its hours with one button and its other costs with another, onto the same draft, and a project can make a job for every approved phase in one press. A line can stand on one bill only.
- **A billed charge stays.** While a charge is on an issued invoice, its amount, customer and day cannot be changed and it cannot be archived; the message names the invoice. Void the invoice first, or give a credit.
- **Percentages with early billing.** A waiver or a fee in percent can stand in the same price rule as day, week and 28-day prices, also when the 28 days are billed as soon as their price is reached. The fee is on the same invoice as the time, and never twice.

## Test it yourself
1. Customize, price rule with day, week and "per 4 weeks", percentages "Waiver" and "Eco fee"; prices 100, 400, 1000, 12, 2. Hand something over 18 days ago and press Generate charges: 1,140.00.
2. Add a second table "Costs" to the same record and a button "Bill costs" for it; press it twice: each cost is billed once.
3. Issue an invoice that collected a charge, then change the charge: it is refused and names the invoice. Void the invoice: the charge can be changed and is billed once more.
4. Or run `node --import tsx --test test/postgres/charges-together.test.ts` (about four minutes).
