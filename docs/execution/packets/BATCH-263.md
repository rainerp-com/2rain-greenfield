# BATCH-263 — one count of a line, who has what now, holds without the built-in orders, a clock on a line, an action that takes parts and issues the bill

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BATCH-263` from `origin/packet/BATCH-262` `4b62de237`, merged again at `813d56cfa` and `0d17e0e20` (two small cures, code final). Integrator lane: no new feature. Critical by content: money (what is billed), holds of stock, who may finish a record, one lock.

## Merges, each its own commit
1. QUANTITY-1 `4fd134554`, `b315ac1d0`, `260fbb509`. 2. HAS-NOW-1 `e35be22e0`, `4b4ce6c36`, `0b49d9017`, `b759582fd`. 3. HOLDS-HOME-1 `6085ece26`, `203fe36ec`, `26a178450`. 4. LINE-HOST-1 `25145c90f`, `09455879e`, `95eda2a9d`, `9f5796695`. 5. STEPS-2 `644cc6b58`, `f587ee432`. The orchestrator's plan text of 23 December stands as written.

## Numbers
- **Migrations.** 0269 record_has_now (0263 in its lane; its copies of 0261 and 0262 are 262's 0263 and 0264 and went), 0270 holds_without_order_link (0263, then 0269 in its lane), 0271 line_clock_locks_record (new here: `time_apply` of 0256 whole with one block). `db/schema.snapshot.json` made anew on 271; its only order that differs in the sandbox, `attest_booking_approval`, stands as the test image sorts it. Next free: 0272.
- **Readers.** Two new: LINE_TIME_TOTAL_QUERY **192**, LINKED_STEP_FIELD_OPERATION **193** (191 in its lane, taken by 262's list of steps). All of the tree from 140 on listed once: 140 to 163, 165, 172 to 175, 179 to 193, each held by one name. Next free: 194, in every family.
- **Shards.** 691 files in 301 shards (above 304 one evidence download holds more than its 32), none of several files above 480 s. New files: `has-now` 277, `-finish` and `-money` 276, `-lists` 301, `holds-equal-figures` 286, `-ordered-for-removed` 252, `-without-shipment` 236, `line-account` and `-advice` 286, `-cases` 159, `line-host` 300, `-automation` 301, `-clicks` 146, `three-in-one-line-hours` 144, `step-field` 276, `step-posting` 280, `-approval` 3, `-books` 234, `-locks` 183, `-words` 204.
- Tables 330, CLASSIFIED 1815.

## Built here, because no piece has both sides
- **(a) A clock on a line counts on its record.** Close, and an action with the rule "nobody is clocked in", are refused and say on which line. Of lines no number of people is told: their time is a right of its own.
- **(b) HAS-NOW-1 beside STEPS-1.** A Return that also moves the job is named as the way back when the job stands where it can be moved (or was moved already); with no job named it is not. A step that may stay undone hides nothing. A slip, a bill or a booking step beside it may refuse, so nothing is promised then: that finish is silent (listed). One press that gives back, moves the job, stops the person's own clock and closes works; somebody else's clock still counts.
- **(d) STEPS-1's clock on a line** works from the line's own action and from another record that links to the line, both on PostgreSQL. **(e)** A record a step opened lets go of its unit when it finishes, and what an end hands on to the record it opens is not asked back. **(c)** After one press that takes the parts and issues the invoice, QUANTITY-1's count of each line and the page agree: all taken, nothing left to take, billed whole.

## Binding notes, answered
- **QUANTITY-1.** `suppliedClaims` is the sixth argument in both readers; `slip` and `revision` both stand in the page's SQL. STEPS-1's edits in `line-stock-hold.ts` and `block-pairs.ts` stand beside it.
- **HAS-NOW-1.** 1 numbers above. 2, 3, 4, 5 are (b), (e) and the clock above; also the reviewer's narrower silent finish (a unit already back that stands elsewhere) is cured. 6 `clocksStopped` reads `hasNow`: lines count, a forgotten clock or one of a closed account stops nothing. 7 the random test runs again with lists of up to three steps, both directions. Of two ways back the shorter is named. `parts` are left out for bookings only.
- **HOLDS-HOME-1.** 0270 with its control, comments, record, snapshot. The exit list has the one new step on the cost wire; the three rental steps are no wire and are not on it (the right is named by its ID). Its own lane had put them on the list: not taken over. One assertion that could not fail now can; the list says that one wire stops all, and what is left without both modules compiles.
- **LINE-HOST-1.** 1 the untrue sentence is gone and its test turned round. 2 the dead button: a read inside an action's write is no snapshot, so clocked hours are left out there as for a person who may not see them. Cured where every read passes, so the packet's own exception in the clock went. Tested on records that show hours: a slip, a made record, a bill, clocking in and out, in a list and by themselves; the stock and booking buttons are not steps of a list yet. 3, 4 tests and controls; the race is 0271 (the packet's race test asserted the old way and was changed). Clocking out takes no new lock. 5 NOT offered on records whose people clock only on lines (owner, 23 December): open. 6 merged.
- **STEPS-2.** 1 reader 193. 2 262's line kept, with the refusal of "bill what was taken", STEPS-2's branch beside it. 3 limit 6, STEPS-1's 4. 4 the lock of the number series stands right before the number is given; L2 green. 5 the refusal "goods came back" has its own words in a list; those of credits come through as they are (a list makes no credit, so no test for `creditedCustomers`). 6 dropped by the orchestrator: every compiled action has an end stage. 7 `undeclared` closes the approver's right; the steps as bound and their figures are both in the digest and the decision. 8 the four outcomes are in the catalogue and the family check. 9 Finish is not refused for the clock its own list stops (`has-now-lists`). 10, 11 `steps-beside-others`: each step can be taken off as the assistant names it; no unit, quantity, currency, tax code or price term is offered to a step. 12 262's 0268 alone. 13 no choice added.
- **From 262's join review.** No new way to open a record came in. An opened record's first move may not set a field or post (tested), and an action that opens a record says so.

## Found at the join
- **STEPS-2 beside 262:** an approval looked for the record of every step, also of one the list has yet to make. A design with an approved action that takes or issues could not go live at all (the old release stayed, without a word in the test). Cured, with a control. The assistant took a posting step for an opened record when it was taken off: cured.
- **FACTS-1 beside HAS-NOW-1:** a finishing action with the owner's clock rule told everybody how many people are clocked in. Such an action now leaves the clocks to the rule. The test of a clock on a closed job clocks in after the close, because a job no longer closes with a running clock.
- **In batch 262 already:** the test E10b looked for a readable column name and could never pass; two billing unit files could not load alone (a constant read while two files import each other); two unit files stood in two CI parts. All cured here or in 262 since. 262's cure of the billing files (`8b2ca4e8a`) made two generic files import a product module, which the press law refuses (red on 262 as well): the constant now stands in the canonical model.
- **The first full run** (51428876372 at `088454c48`: 276 jobs green, 9 red, 54 stopped with it), each red cured at its cause, no limit raised:
  - `returned-unit-exchange` 4 and 5: not a second check. The id that stood twice is the hire: since HAS-NOW-1 it has the unit by the exchange and by the hand-over, one row for each. The test now asks the two apart, counts the checks in the database (one for each unit that came back, also when the exchange or the end is sent twice; a second one with another key is refused by the database) and reads which unit each is about. Controls: `gt-key-not-from-the-step` and, for the end, `batch-263-end-sent-twice`.
  - `returned-unit-check` 10: LINE-HOST-1 had put "Open line" before "Select" in a table's row, so a person's first link led to the line's own page. "Select" is first again. Both ways to Pass work.
  - `page-budget`: STEPS-2's "How to undo it" left the page's one read on every record. It asks the design first: an app whose lists post nothing pays nothing. Purchase order 36 of 38, sales order 56 of 56. With a control.
  - Integration 205, 206, 208, 210: an operation was looked up before the policy was asked (GREEN-TAG-1); a malformed list of operations is refused after it again. Integration 283: the test's own list was behind (an approval request also brings the words for its figures); no move ran without its yes.
  - The others (`g16-linked-reads-s2`, `owner-clicks-merge-customer`, `standing-authority`, `price-difference-account`) come cured with batches 261 and 262.
- **The general rule (nothing stricter for a recorded change), each piece looked at:** no compile check became stricter. QUANTITY-1 reads only; HAS-NOW-1 refuses at the press; HOLDS-HOME-1 accepts more; LINE-HOST-1 allows clocks and a total refused before, and its refusals existed with other words; STEPS-2's checks ask only steps no design could hold before 193.

## Gates
One lane of the two on this branch, Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`; final code `6a8c7b592`.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (6,273): clean.
- PostgreSQL, 0 failed, on `6a8c7b592`: `page-budget`, `step-posting`, `step-posting-words`, `returned-unit-exchange-over`. On `03a2bc500` or its parents (the later change moves one question out of the gateway's methods): `returned-unit-exchange`, `returned-unit-check`, `booking-edges-exchange`, `price-difference-account`, `owner-clicks-merge-customer`, `standing-authority`.
- Integration: `surface-data-binding`, `semantic-gateways`. Unit: every file ran; one red was real, `customization` (every public method of a gateway is routed): the page-budget cure had added one. Cured. `compile-perf` alone: green. The production build stands.
- Architecture on `03a2bc500`: 420 passed, 6 failed, the same six as STEPS-2's sandbox (four need a real Docker, two a lease that cannot be written).
- **The other lane**, on the tree with all five pieces, 0 failed: 91 PostgreSQL and browser files, 495 tests, the last 56 files on `8abbdcf73` (with STEPS-2 97b53a8ae and batch 261): every `step-*`, `has-now*`, `line-host*`, `line-account*`, `holds-*` and `unit-exchange*` file, most of `booking-edges-*`, `returned-unit-*`, `part-for-record-*` and `unit-stock-*`, merges, credits, time and labour cost, `three-in-one-service` and `-together`. `three-in-one-together` first lost its browser to the sandbox's memory and is green alone. All 29 integration files; the production build; both schema snapshots made anew, no difference.
- **On GitHub, second full run 51454478342 at `044fefa81`: 339 jobs green, none red.** It is the code of this record; what came after it here is text.

## Controls for GitHub (82 new, 33 whose text or place moved)
New: BATCH-263 10, QUANTITY-1 12, HAS-NOW-1 19, HOLDS-HOME-1 7, LINE-HOST-1 12, STEPS-2 22. Moved: BOM-5 3, CANCEL-EFFECTS-1 2, CUSTOM-RESERVATION-SOURCE-1 2, FACTS-1 1, HAPPENED-1 1, PART-FOR-JOB-1 1, RESOURCE-ALLOCATION-1 1, STEPS-1 2, TIME-CLOCK-1 18, TIME-TOTALS-1 1, UNIT-STOCK-1 1. `expected-red validate`: 6,273 entries name live text, none of 262 is gone.
- **Red and restored here:** `batch-263-end-sent-twice`, `batch-263-names-a-button-not-allowed` and `step-stock-commits-alone` (both first red for another reason than declared; declaration corrected), `batch-263-undo-asked-of-every-record`, `step-post-without-approval`. Also, by the other lane, all red for the declared reason: `batch-263-job-stands-now`, `-own-clock-stops-itself`, `-opened-check-lets-go`, `-line-clock-unseen`, `-line-clock-beside-close`, `-hours-read-inside-a-write`, `-made-step-read-in-approval`, `step-post-by-machine`, `step-refusal-has-a-way`, `line-host-step-clock-reads-no-total`, `last-piece-held-twice`, `lowered-hold-outside-stock-lock`, `hold-identity-locks`, `facts-people-counted-for-a-stranger`, `time-totals-single-snapshot`, `time-entry-company-is-record-company`, `hn-clock-nobody-can-stop`, `hn-forgotten-clock-locks`, `hn-engine-moves-unread`, `hn-two-ends-name-each-other`, `hn-own-step-gives-it-back`.

## Listed
- **STEPS-TWO-ENTRIES-1, for the owner:** a company that keeps its stock in the books cannot take parts at their cost AND issue the invoice in one press. It is refused whole and in words, nothing wrong is posted; it works where parts are only counted. LEDGER-ENTRIES-1 is to lift it.
- The clock rule is not offered on records whose people clock only on lines (owner's direction). Of the record itself the sentence tells how many people are clocked in, as HAS-NOW-1 has it.
- An action whose own slip, bill or booking step may refuse promises no way back: that finish is silent. A company's bills keep the unit of a supplier's line as plain text that a step may set: it changes no amount.
- Issue by hand of a draft that holds lines of the same job can end in "try again" on one side (STEPS-2). `record_has_now` still answers `clocks` for the older reader of 0265; nothing else reads it.
- `hours of lines`: LINE-HOST-1's small points R2 to R4 as its review lists them.
- Join review's small point 2: some 30 unit files hand Customize the design as written, not as compiled; not quick, open.

## Not verified
- The controls not named above. A real signed-in customer company; every browser walk but those named.
- What each piece's own record lists.

## For the owner, two sentences each
- **One count of a line.** Ordered, taken, back, billed and credited are now counted in one place, so the page, the bill and the order advice say the same number. Nothing you see is asked of you; it only stops figures from disagreeing.
- **Who has what now.** A unit's page says who has it, and a record does not finish while a unit is still out or somebody is clocked in: it names the button that brings it back. A clock somebody forgot does not lock the record.
- **Parts kept for a job, without the built-in orders.** A company that does not use the built-in sales orders and shipments can hold parts for its own jobs. The parts stay kept until they are taken or let go.
- **A clock on a line.** People can clock in on one task of a job, and the job adds up the hours. Closing the job says on which line somebody is still working.
- **One press to finish.** An action can now also set a date or a choice, take the parts and issue the invoice, up to six steps. You read the parts, the customer, the dates and the total first, and all of it happens or nothing.

## Test it yourself
1. Open a task with "Open line" on a job, clock in, then try to close the job: it says on which line. Clock out and close it.
2. Hand a unit over on a rental and press Close: it says that the unit is still out and which button brings it back.
3. Customize, "A move also does a step": let Finish take the parts, bill and issue, with the date step ticked. Press Finish, read the figures, confirm; the parts are gone, the invoice has its number, and "How to undo it" stands on the job.
4. Press the same Finish on a job without parts: it says what to press instead.
