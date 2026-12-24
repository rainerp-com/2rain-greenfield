# BATCH-266 — a delivery that hands over the unit with its stock, a line billed in shares, time that is not charged, billing by calendar month, money back for time billed ahead

Status: BUILT (all five pieces joined; what ran in the lane stands under Gates, full CI rides the pull request)
CI tier: pending full
Branch `packet/BATCH-266` from `origin/packet/BATCH-264` `a98fe7c5d`, merged again at `46d269e2a` and `e25d9fb3e`, and with `origin/packet/BATCH-265` `0697430fc` and `d965ace17` (its final record). Integrator lane: no new feature. Critical by content: money that is billed and credited, bookings and stock, who may finish a record, three download steps in one workflow file.

## Merges, each its own commit
1. DELIVER-UNIT-1 `3985ec9b5` (cd0025a59), `232929b36` (d270fae1b), a2e9d243f. 2. EVERY-LINKED-1 `9fccf33a2` (b9ba3a99c), `94195c29f` (999d1baff). 3. PAUSE-RENT-1 `fe3b7b377` (b8f4dfca5), `07bca3747` (6cc1a1d93), `80df68179`, `a72ca919e` (98b48c69b), 98d46c49d with 5. 4. FORM-GAPS-1 `e55ff284f` (83a4ff57c). 5. CREDIT-AHEAD-1 `041c1be91` (cc5d2df6d), `0d708eea8` (b88c7f133), `e690c768e` (daa47d6a5), 4315a827e. "All pieces joined": `d4c3587a7`. PRICE-KIND-1, HIRE-CORRECT-1, REPEAT-BILL-1 and HIRE-RIGHT-1 go into BATCH-268 (orchestrator, 02:35Z).

## Numbers
- **Migrations** (265 has 0276 to 0279). 0280 supplied_shares (EVERY-LINKED-1, 0274 in its lane), 0281 reviewed_unit_steps (DELIVER-UNIT-1, 0273), 0282 booking_down_time (PAUSE-RENT-1, 0272), 0283 staff_closed_parts (new here). Each function was compared with its last text: `open_item_supply_lines`, `_billed_whole`, `_billed_twice` start from 0275; `_supplied_forward`, `_supplied_by_key_prefix` from 0262; `inventory_lock_document_grant` from 0099; `booking_linked_state` from 0139; `booking_fulfil` from 0088; the inner `booking_apply` and `booking_owner_live` from 0254 (0268 replaces only the outer `platform.booking_apply`); `staff_member_closed_part` from 0277. None is replaced by two of the four. Next free: 0284.
- **Readers.** BOOKING_PAUSE 195, LINKED_STEP_STOCK 197, DOCGEN_SHARE and STAYS_FINISHED 198 (two families), BILLING_UNUSED_TIME 200, GIVEN_TEXT 202. `line-host.test.ts` lists 191 to 200 and 202.
- **Shards.** 753 files in 322 shards; packed from scratch it is 322 too. More than 32 evidence files end in 1: FEE-28-1's cure for the endings in 2 (two downloads, by the digit before) is used for 1, 3 and 4. The limit of 32 and its test are untouched. This changes `.github/workflows/ci.yml`: a Critical read before the queue.
- Tables 337, CLASSIFIED 1935.
- **The database picture.** GitHub's image sorts `human uuid` before `human_id uuid`. On this machine `en_US.utf8` does not: it makes the order the notes call wrong. `C.UTF-8` makes the picture of `origin/main` byte for byte, so it was used here; `check:schema` passes on 283 migrations.

## Found at the join, no conflict in git showed it
- **Every credit of CREDIT-AHEAD-1 with a percentage was refused.** 264's rule "a line billed whole stands on one bill" (0275) took the credit's two lines, the time and its percentage, for two bills of the hire they name. The button drafted nothing: 6 of 8 cases of `credit-ahead-press` red. 0280 now says that a credit line for time not used is no bill. Green, 300.00 + 36.00; control `batch-266-credit-is-no-bill`.
- **What a delivery posted was hidden from its page.** 263 lets the page ask only where an action posts by its list; a step that moves a unit's stock was not among them. `recordsPostByStep` holds both.
- **A control that tested nothing.** `linked-step-return-latest-by-state` changed the text of 0139, which 0281 replaces. It points at 0281 and is red again. A search over all controls found no other one that a migration of this batch outdated.
- **PAUSE-RENT-1 imported a product module into generic code** (`module-press-law` red). `unreadPauseEdges` stands in the canonical model now, where its own lane put it too.
- One unit file stood in two CI parts.

## Join review (ACCEPT at d4c3587a7; the points accepted at eac0a22d6)
- **S1.** A return typed before the unit was marked as down said that it "went out after that time", which is false. The booking's own Return says it beside the field, the linked one after the yes: "It is recorded as down since ..., so it cannot have come back before that. Correct the down time first, or enter a later time." Tests: `pause-rent-page`, `collected-while-down`.
- **S4.** `delivered-down-billed`: out by the delivery, down days 3 to 6, billed early on day 18, back by the pick-up on day 40: 1,000.00 + 600.00 and 120.00 + 72.00. Down days 4 to 9 entered after the bill, back on day 19: 224.00 named as a credit, nothing billed again.
- **S3, S5.** The newest 264 is in; the comments of 0280 name 0275.
- **265's closed lists.** For a signed-in owner `share` and `kind=unusedTime` of a document button are closed until their own review, in STAFF_PARTS_CLOSED and in the database (0283), beside `perLinked`. `stays` and `textGiven` of a rule on an action are answered as open: they touch no money, stock or booking. The down-time and charge-stop choices are listed under `addBookingSlotTasks`, which is closed as a whole, and `deposit` stands only inside `share`. If `addBookingSlotTasks` is ever opened, its review names `downTime` and `chargeStop` (S7).
- **S6, as intended.** The price rule form offers a signed-in owner "Every calendar month, on its first day"; it only sets when invoices fall due.

## Binding notes, answered
- **DELIVER-UNIT-1.** Migration and reader as above, both control files follow. No other piece restates `booking_linked_state`. The unit's stock keys are first in the plan of LEDGER-ENTRIES-1: its places are locked with the open draft's rows, its items in the plan. Its record holds its results.
- **EVERY-LINKED-1.** 0280 after 0275, from its text. A line billed by "Bill lines" without a lock is held after Issue: `billed-charge`, '"Bill lines" without a declared lock', run on the joined tree.
- **PAUSE-RENT-1.** Numbered after EVERY-LINKED-1's; its later fix (one press bills the second early bill) and its record are in.
- **CREDIT-AHEAD-1.** No migration; PAUSE-RENT-1's newest commits kept; the guard in `arrears.ts` stops only the giving back. The test helper it moved to `hire-design.ts` keeps 264's extra changes. Its final record is in (4315a827e).
- **FORM-GAPS-1.** Its hand edit of `ci.yml` is not taken. The approver reads the calendar month and the percentages; "it stays so" and "needs a text" stand side by side in form, assistant and compiler.
- **The general rule (nothing stricter for a recorded change), each piece looked at.** DELIVER-UNIT-1 takes two refusals away; what it refuses is about a Return that opens a record as a step, refused altogether before. EVERY-LINKED-1: the checks on "Keep it so" and on shares are about blocks that are new; its change to the "second type of invoice" question is still asked only of the change being saved. PAUSE-RENT-1, FORM-GAPS-1, CREDIT-AHEAD-1: every new refusal needs a block of the piece itself. None could be live before.

## Gates
PostgreSQL 16, Node 22.22.2, the machine's Chromium. The orchestrator stopped the long local gates (04:00Z); the pull request's full run does them again.
- **On the tree with 265** (`7db9abaa1`; after it only records), passed/failed: `credit-ahead-press` 10/0, `collected-while-down` 1/0, `delivered-down-billed` 3/0, `pause-rent-readings` 3/0, `pause-rent-clicks` 5/0, `staff-open-kinds` 1/0, `staff-open-sets` 1/0, `delivered-unit-clicks` 1/0, `billed-charge` 10/0, `billed-shares-money` 1/0, `docgen-bill` 21/0, `merge-owed` 6/0. Architecture, the whole folder: 40 of 43 files green, `module-press-law` among them; red only six cases of this sandbox (`dependency-boundaries` 17 to 19 and `repository-hygiene` 9 need a real Docker, `test-lock-observability` 8 and 20 fail for user root; all six are red in the lanes' records and on older trees too). `compile-perf-combined` 5/0. 16 unit files that pin counts, lists or words: all green. Typecheck, the production build, `check:schema`, `regen-shared --check`, expected-red `validate` (6,556), `git diff --check`: clean.
- **After the review points, before 265** (`eac0a22d6`): `delivered-unit` 24/0, `delivered-unit-invoice` 3/0, `collected-unit-due` 1/0, `booking-times` 5/0; just before it `pause-rent-page` 6/0, `delivered-unit-page` 7/0. Unit files in the order of their names, as far as they got: 87 green, none red.
- **All five pieces joined** (`d4c3587a7`): `charges-together` 6/0, `record-stays` 12/0, `credit-ahead-by-hand` 7/0, `-periods` 5/0, `-issue` 1/0, `-rollback` 2/0, `charge-stop-early` 9/0, `given-text` 7/0, `calendar-month-bills` 5/0, `pause-rent` 1/0, `-safe` 6/0, `-percentages` 3/0, `-credit` 4/0, `owner-clicks-calendar-month` 1/0; `credit-ahead-amounts` 9/0 with the last piece.
- **Earlier trees of this branch**, their code not touched since: `billed-shares` 14/0, `-buttons` 9/0, `step-posting-locks` 26/0, `step-posting-books` 9/0 (pieces 1 and 2); `collected-unit` 7/0, `delivered-unit-publish` 1/0, `charge-stop` 8/0, `pause-rent-exchange` 3/0 (with piece 3).
- **Red once and why.** `record-stays` and `pause-rent-clicks`: a click ran into its time limit on an overloaded machine; each passed when run with less beside it. `booking-times`: a comment in a migration was changed while it ran; it passed on the committed tree. `collected-while-down`: its first draft named its design wrongly.

## Controls for GitHub (93 new, 37 changed or re-pointed)
- **New:** all of DELIVER-UNIT-1 (19), EVERY-LINKED-1 (23), PAUSE-RENT-1 (20), FORM-GAPS-1 (10), CREDIT-AHEAD-1 (19); `batch-266-credit-is-no-bill`, `batch-266-shares-closed-for-staff`.
- **Changed or re-pointed:** BILL-AT-CAP-1 `bc15-too-much-unsaid`; BILL-TAKEN-1 `taken-returned-then-shipped-again`, `taken-billed-other-way`; BILLED-CHARGE-1 `bc1-archived-billed-twice`; BOOKING-1 `booking-workflow-hold-grant`, `swap-resource`, `pause-resume`, `partial-quantity`, `change-quantity`, `manual-noshow`, `steward`, `correction-age`, `recovery-attendance`, `swap-target-company`, `correction-stored-age`; BOOKING-SLOT-UI-1 `booking-live-owner-check`, `booking-busy-record-live-read`; BOOKING-SLOT-UI-3 `booking-state-limit-enforced`, `booking-state-limit-after-receipt`; CI-EVIDENCE-DOWNLOADS-1 `evidence-download-unbounded`; G19-CLASS-RESERVATION `booking-class-place-command`; GREEN-TAG-1 `gt-opened-without-its-first-move`, `gt-refused-part-left-out`, `gt-opened-has-nothing`; LINE-BILL-FORM-1 `owner-bill-picker`; LINKED-STEP-S1 `linked-step-no-time`; LINKED-STEP-S2 `linked-step-return-no-time`, `linked-step-return-latest-by-state`; MANY-MAKERS-1 `mm-line-on-two-types`; MERGE-RECORDS-1 `merge-bill-button-lines`; RESOURCE-ALLOCATION-1 `allocation-other-company-resource`; UNIT-EXCHANGE-1 `ue1-other-item-unlocked`, `ue1-late-exchange-now`; UNIT-STOCK-1 `unit-stock-one-connection`, `unit-stock-other-role`; X20-RESOURCE-BLOCKED `booking-blocked-snapshot`; X9-S1B-KERNEL `x9-grant`.
- **Run red and restored here:** `batch-266-credit-is-no-bill`, `batch-266-shares-closed-for-staff`, `linked-step-return-latest-by-state`, `mm-line-on-two-types`, `taken-returned-then-shipped-again`, `taken-billed-other-way`, `x9-grant`, `owner-bill-picker`, `booking-busy-record-live-read` and the three `evidence-download-*`, each on the tree of its time. The others were not run here.

## Listed
- **A limit (join review S2).** A record that is billed in shares by one button and whose time is billed ahead by a price rule: its credit for unused time is refused with "billed another way", because rule 7 of 0280 reads it as a bill beside shares. A person credits by hand. Nothing refuses such a design.
- The exception for credits stands in both reads of 0280; the control proves the first (`open_item_billed_whole`), the second (`open_item_billed_twice` without a list, run once after an upgrade) has none.
- A Return as a linked step takes off a planned stop and ends down time, by the booking's own engine; unlike the booking's own button, the job's page does not say how many days are not charged.
- What each piece's own record lists as open.

## Not verified
Full CI. The rest of the unit suite (about 300 files), the integration, compiler and agent suites. Of the pieces' own PostgreSQL files: `many-makers*`, `returned-unit-stock` and `named-approver` were not run on a joined tree (their lanes report them green). The 120 controls not named above. `fresh-tenant-full-replay-schema.snapshot.json` was not made again: it follows the shipped release only, which this batch does not touch.

## For the owner, two sentences each
- **Delivered.** The driver's button on the delivery job hands the unit over, takes it out of stock and starts the hire, all three or none. A pick-up does the same the other way, and a time that was earlier can be typed and is read back first.
- **Finished stays finished, and shares.** A closed job can no longer get an open task behind your back. A phase can be billed 40 % now and the rest later, never above what was agreed.
- **Time not charged.** Days a unit was down, or after the customer said "done with it", are left off the bill, and the bill says why. If those days were billed already, the next bill is smaller, or the page names the credit.
- **Calendar month and reasons.** Bills can be cut on the first of each month. An action such as Cancel can ask for a reason without asking it of others.
- **Billed ahead, back early.** A price rule can give back time that was billed ahead and not used, with one button that drafts the credit. An invoice for time ahead can still only be issued once that time has passed; that question is yours.

## Test it yourself
1. Hire out a unit through a delivery job: press "Delivered", read the place and the start, confirm. The unit has left stock and the hire runs.
2. Mark it down for two days, return it after seven at 30.00 a day, press Generate charges: 150.00, and the line says why.
3. Give a job line 10,000.00 "in shares", press the bill button with 40, then with 100: 4,000.00, then 6,000.00.
4. Or run `node --import tsx --test test/postgres/credit-ahead-press.test.ts` (about four minutes).
