# OUTSIDE-1-LINES — the lines of a record and the records it links to, for people outside

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0410_outside_lines.sql`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
- **Rights: no login, role or person gets one more.** No new login, role, table or function that a login may run. The five new functions below run only inside the ones that were there.
- `outside_held` asks whether whoever opened the pages still has one right in this company; for a kind that all companies share, a role in one company alone is not enough.
- `outside_reads_beside` works out, once for each design, where lines and linked records are kept. `outside_kept` and `outside_place_beside` take out what does not go out now.
- `outside_said_beside` words lines and linked records for the terms an owner signs.
- `outside_plans.asks`, a new column: which rights each of these parts rests on.
- Changed: `outside_read` (reads them), `outside_out` (asks those rights), `outside_sorted` (knows both kinds), `outside_plan_reads`, `outside_place`, `outside_door_shown` (says which part is off for a missing right) and `outside_decision_terms`.
- **A visitor could see**, of a record that is shown by a page for everyone: the chosen fields of its lines, at most 100, by their number, and "there are more"; and chosen fields of a record it or a line links to.
  A linked record needs no yes of its own: a machine that is not on the site itself is named beside a job that shows it.
- **Never goes out:** the ID of a line or of a linked record; how many lines there are beyond a hundred; an archived line or linked record; anything of another company; a second step along links; an amount of a linked record; what holds or once held an item's cost.
- **"Not available"** is all a visitor reads where a link leads to a record that is archived, merged, of another company or gone, and also where the link is empty. So the words do not tell that something is linked.
- Still closed: no password, no process, no page, no address; without the installer's word `outsideDoor` nothing goes out.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? The blocks "Outside page" and "Show outside", which already offered lines and linked records. Proved on made-up types.

## What stands
1. **Lines are a part of `outside_record`,** no function of their own. That is the least code: one statement finds the record by every condition of its view, and its lines under it, at one moment, with the door asked before and after.
2. **Each part has rights of its own,** asked at each read: the type of the lines, the type a link names, and for an amount on a line the three price lists. One that is missing takes off that part and not the page; the preview names it.
3. **Amounts are found by the type of the field,** by the one list the approver and the form use (`amountsShown`), now also for lines, before the rights are written down.
4. **Signed:** the lines, each of their fields and each linked field are items of their own, with name, type, choices, the link and what the design fills them with. Pages signed before show none until a new yes.
5. **The preview** and the reader are compared by one test on the same records of an installed application (`outside-lines-preview`). An archived linked record, which the preview still showed, now reads "Not available" there too.
   How staff see a merged one elsewhere: under its old name, which leads on to the record that was kept. People outside get nothing of it.
6. **A text that looks like an internal ID** ("shop.north:gate") stays out for people outside, on a line and on a linked record as well. The form where the fields are chosen says so, and the preview says so in the place of such a text.

## Where the design was left, and why
- `outside_lines(door, view, record, after)` is not made, and there is no next page of lines: "There are more. Ask us." is all a page says.
- A right that is lost and comes back brings its part back without a new yes; for the page itself that still needs one. The brief asks for the part to go and not the page. **For the reader to judge.**
- An owner who lacks such a right can sign all the same: the terms name the part, and it stays off. The preview says so.
- **The customers' pages:** their lines and linked records stay in, for their items do not say their type yet. Whose record a link must name is already in the digest.

## Times
100,000 jobs, 1,000,000 lines, 100,000 machines, 200 jobs shown; milliseconds in the sandbox, after a restart and then warm: a page of 24 with a linked record each 40, 18; one record with 10 lines and a linked record each 22, 12;
all 24 records of a page, one after the other, 266. Lines are found by the index each link has, linked records by their key, a page by the key of its table. All under 50, so no index.

## Tests and controls
- **On `c7bb56e08b`, the final code** (after it only documents, and the group in which CI runs the new comparison). **PostgreSQL, 43 files, 332 cases, all green:** `outside-lines` 16 and `outside-lines-preview` 1 (new), `outside-visitor` 24, `outside-door` 33,
  `outside-door-clicks` 1, `outside-preview` 30, `outside-former-costs` 4, `application-grants` 4, `migrations` 10, `trust-substrate` 3; storage: the eleven `module-storage-*`, `staff-storage-refusal`, `storage-payload-family`, `inventory-storage`; agreed prices and who
  sees them: `price-kind-`, `credit-limit-`, `lines-move-`, `refused-edit-`, `starting-values-agreed`, `line-prices-roles`, `line-prices-people`, `role-shown-prices`, `role-sends-prices`, `prices-home-own-records`, `price-lists`; the three `role-reads*`; the five `record-parts-*`.
  `record-parts-made-up` was over its time of 15 minutes the first time, with the architecture suite and the unit files beside it on four cores; run again in full with one file beside it: 7 of 7 in 7 minutes.
- **37 controls, each red for its own reason alone and back,** on the same commit: 13 new `outside-lines-*` (the record's own condition; company of the lines, of the linked record; right to the linked type, to the price lists, to a shared
  type, in this company, at each read; the same words; the second question after the read; archived line and linked record; lines of that record) and the 24 older ones whose lines now stand in `0397`.
- **Unit:** the 33 files that read what changed, all green, among them `outside-door` 10 and the one marked for the join, `outside-view-customize` 41, `outside-page` 13, `customization-upgrade` 149, `surface-data-binding` 180.
- **Quick checks:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; the schema snapshot is made anew, the picture of a fresh installation came out the same.
- **Architecture, all 54 files:** green but for what needs a real Docker, for the orchestrator: three "matrix ..." in `dependency-boundaries`, "matrix lock and legacy-process waits" in `repository-hygiene`. `test-lock-observability` as in the visitor's record: its 8th test is
  red and it stands still at its 15th, so its last six did not run. `test-reachability` was red for a group of tests over its time budget; the new comparison has a group of its own now, and it is green.

## What the next pieces must know
- **Piece 6 (customers).** In `outside-door.ts` give the items of `customer` their type (`audience === 'everyone'` stands twice). Then `outside_reads_beside` must add to each link the columns by which its type names a customer (`links.whose`), and the
  join in `outside_read` one condition: each that is filled names this customer, and one is; a linked customer must be this one. The rights to the lists in `whose` belong to `asks`. Staff read "–" for an empty link on a customer's page: make it the same words.
- **Piece 7.** A total or formula of a line has no column, so it is left out as "worked out". The site draws a part with `notAvailable` as "Not available", and `more` as "There are more. Ask us."
- **What a design writes into a line's field** rests on `fillsOf` and `copiesOf` in `outside-costs.ts`: starting values, copies of buttons, fills, opened records, exchanges and own-company bills, words of a bill's lines, `setField`, `addLine.values`, page buttons, `mark`.
  Not followed on this branch: `describeFieldId` of a bill and of its lines, `stampFieldIds`, `shortfall`, a line's number and links from a step, clocks. One test in `outside-door.test.ts` is marked `todo` for the join with `packet/COST-FOLLOW-1`; take the mark off there. **It comes before any page opens.**
- **The join with `packet/OUTSIDE-1-PICTURES`.** Both migrations restate `outside_sorted`, `outside_place` and `outside_decision_terms`; the later one must hold both changes: the kinds `picture`, `linked`, `lines`; `|| outside_place_beside(goes, v)`; `|| outside_said_beside(d.signed, g.key)`.
  Theirs also restates `outside_reads` and `outside_window`, which are untouched here. In `outside_picture_window` add `"lines":null,"linked":[]` beside `"fields":[]`. The controls that quote these functions follow. The words of `later` name no kind any more.

## Not checked
- The full combination run and the pairs of blocks: GitHub's. The rights a view itself rests on are asked as piece 2 left them.
- Lines or links written while the reader works are seen as they were at that one moment. The limits under many visitors at once.
