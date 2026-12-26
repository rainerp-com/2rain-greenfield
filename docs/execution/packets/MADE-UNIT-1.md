# MADE-UNIT-1 — A finished piece becomes a record of its own, once, and the undo of the finish takes it off again

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/MADE-UNIT-1` from `packet/BATCH-274` 610cd3762. Critical by content: stock and what can be booked. No migration, table, permission, role, account, tax rule or change kind. No STOP. Reader 248 (operation; 240 in the lane). Two trades: a workshop (a trailer it builds for its own fleet), a repair or tool shop (a rebuilt pump, a tool with a tag), a rental yard (kits it assembles).

## What a person sees
1. **Customize:** "Put into stock on Finished goods also opens Equipment". The form offers it for every kind of record the company built that links to the finish. Where a unit of that kind is stock when it is booked, its number, item and place are chosen already. Anything the finish, its line or the work order says can be copied, and the day of the finish into a date.
2. **Before the yes to a finish:** "The same confirmation makes one Equipment record of this piece, with its number. If that is not possible, nothing goes into stock."
3. **Before the yes to its undo:** "Equipment “SN-1” was made of this piece and is archived with it." Or the reason it cannot be: "... Repair “R-1” still names it. Archive that one first; if it has to stay, the piece stays in stock too."

## What exists and is reused, what is new
- Reused: `addLinkedStep` with `opens` (GREEN-TAG-1), its form, assistant, approver text, own rights and one transaction; the finish and its undo (MAKE-STOCK-1); the unit that is stock (UNIT-STOCK, BOOKED-NUMBER-1); the archive's own refusals.
- New: a finish may carry `opens`; it copies from three places (document, its one line, the record it was made on) and a day; the undo finds and archives what was made; both are said before the yes.

## Claims
1. One record for each piece with a number of its own: 2 of 5, then 3, are five; a second press, two people at once, a used number or a sixth make none. The record's ID follows from the finish document, which is posted once.
2. All or nothing: goods, their entry in the books and the record are one transaction; so are the undo and the archive.
3. The undo is refused while the record is booked, out, named by a live record, merged into another one, or its piece was sold or moved, and says which. It asks the stored record, so it holds after the choice was taken off; a record of a kind the application no longer has keeps the goods in stock until the kind is back.
4. A record that is stock when booked is that very piece: the compiler asks for the line's own item, place and number, also when the booking is set up later.
5. Nothing is posted for the record. 80.00 a piece goes from cost of sales into stock, 160.00 for two, as before.
6. A design without the choice has the same bytes and needs no newer server.

## Decisions, one line each
- Only an item followed by unit: a lot or 200 bolts go into stock without a record, and the page says so. A missing number stays refused, as MAKE 41 asks.
- Rights: the two a finish needs, and the person's own right to add (undo: archive) a record of that kind, as for every opened record. Without it nothing goes in or out, and the page says so before the yes. Doing it for a person without that right would be a wider grant; nobody gets one here.
- One finish is one numbered piece (MAKE-STOCK-1's "one line"), so two numbered pieces are still two finishes.
- A made record starts without lines of its own; they would keep it from being archived.
- Closed in the real sign-in: `addLinkedStep` waits for its own review as a whole (`STAFF_KINDS_AFTER_OWN_REVIEW`), so `staff_member_closed_part` needs no row.

## Repaired on the way
Taking an opened record off a step that is no action of a lifecycle (a finish, and a Return) was refused with "This lifecycle has no action named ..."; it works now.

## Limits
- "Rents out at" and other places the kind requires come from the work order or the finish; empty there, the finish is refused in words.
- The names in a refusal are shown only to a person who may read those records; others read the kind alone.
- Turning a made unit into own equipment on the books needs the owner's word on accounts; not here.
- After the undo somebody can restore the archived record by hand; it then has no stock and its hand-over is refused.

## Beside a record that follows (RECORD-FOLLOWS-1), as the review asked
A made unit with a "Check" that follows it: the page asks once more, "Nothing is saved yet. This also changes records that follow", then one press makes both, once, the check on the day the unit was made. The undo waits for the check by name; once it is archived the unit goes with its goods, 1 at 80.00 back to 0 and 0.00 (`made-unit-follower`, clicked).

## Review
Code review ACCEPT at e5a8bb501 (`origin/claude/review-MADE-UNIT-1`), nothing blocking. After it only tests and this record changed, no product code. Filed there, not built: a finish that loses a deadlock fails once and is pressed again; a unit typed by hand earlier with the same number is not noticed; two sentences.

## Gates (Node 22.24.0 and 22.22.2, PostgreSQL 16 in the sandbox)
- Types, ESLint, Prettier, boundaries, `regen-shared --check`, `check:app-release`, release lineage, expected-red validate: green. No migration, so no new database picture; `check:schema` not run.
- PostgreSQL, own: `made-unit` 9, `-undo` 7, `-rights` 3, `-gone` 1, `-clicks` 1, `-follower` 1 (the last two in Chromium), `proof2-make-build` 19 with MAKE 41 cured: 0 failed.
- PostgreSQL, neighbours, 0 failed: `stock-finish` and its eight others, `mirror-undo-made`, `document-stock-*` (6 files), `unit-stock-*` (4), `booked-number*` (3), `record-follows`, `-steps`, `-posting`, `returned-unit-check`, `-exchange`, `-stock`, `delivered-unit`, `step-posting-books`, `waiting-stock-steps`, `proof-hire-stock`, `batch-271-joined`. Some of these ran before the last product commits (a merged record, a date of the work order), which touch only made records.
- Unit, compiler, integration: all 539 files. 7,727 passed, 6 failed at first: two closed lists wanted this packet's entries (added), three met a full machine and one another Node version; each passes now, run again by itself.
- Architecture: every file but what this sandbox cannot run, for the orchestrator: `dependency-boundaries` (the tests that kill a container), `repository-hygiene` ("matrix lock and legacy-process waits", needs Docker), `test-lock-observability` ("cannot record its lease", two tests, needs a user who is not root).
- Controls, `test/evidence/MADE-UNIT-1.expected-red.json`: `mu-undo-leaves-the-record`, `mu-kind-gone-unsaid`, `mu-record-of-loose-goods`, `mu-other-stock-than-the-piece`, `mu-older-server-reads-it`, `mu-merged-forgotten`: 6 of 6 red and restored. Two older ones name moved text and are red and restored: `gt-opened-about-the-signed-unit`, `hire-right-delete-says-why`.
- Not run: hosted CI, the whole PostgreSQL suite, a real model call, a phone.

## Test it yourself
1. Customize: jobs that take parts at cost with "What it makes goes into stock"; units that move stock when booked; a link from the unit to Finished goods.
2. Customize, "Put into stock on Finished goods also opens Equipment": number, item and place are chosen; choose the rest, approve, activate.
3. An item with Tracking "By unit", a job for 2: finish SN-1 and SN-2. Two units stand there, and each can be booked.
4. Make a repair that names SN-1, then undo its finish: you read why not. Archive the repair and undo again: unit and goods are gone.
5. Or: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/made-unit.test.ts`
