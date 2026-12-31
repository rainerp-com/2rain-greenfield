# OUTSIDE-1-A5 — A button that makes a record with several lists of lines, choices, addresses and dates

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A5` from `origin/main` f8fca1f721. Row A5 of `OUTSIDE-1-SITE.md`, sections 11 (points 1, 2, 4) and 16. **Critical**: the posting interpreter's create, a migration.

## FOR THE OWNER
- **No new login, role, right, table or setting, and nobody may do more than before.** The schema picture differs in two places only.
- **Two changed functions,** both in migration 0420 (number provisional), and both only close more. `staff_member_closed_part`: what a signed-in person may not send for review alone; five lines more. `staff_part_waits`: what waits inside a set of changes, whatever is opened; the same five parts, and fifteen older ones that were closed alone and open in a set (listed below).
- **What stays closed:** a button with several lists, with chosen lines, with copied choices or with addresses. Each waits in the real sign-in under a word of its own (`moreLines`, `only`, `answers`, `addresses`), alone and inside a set, in the program and in the database; dates with a time wait under `moments`, as before. No company, seed or demo gets such a button.
- **What a company can do once it is open:** one button makes, say, an order from a request: the lines to hire go into one list, the lines to sell into another, with the address, the dates and the choices. All of it is made, or nothing.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button "makes a record from this one" (`documentGenerations`, `create`), widened. No new block, page or change kind. It reads the design of any two types; the tests stand on made-up ones (zibbet, quillon, gaffle).

## The second round (read at 50a86e6b38: one must)
- **The must.** A set of changes that are all of kinds a ready form writes goes past the first list; there `staff_part_waits` and its twin `onNoForm` are asked, and neither knew the new parts. Nobody could get through: the worker rebuilds such a set from the forms. Both know them now.
- **So that nobody falls into this again:** `closed-in-sets.ts` walks every closed part of every such kind through the program (`closed-parts-kept`) and through the database with everything opened (`closed-parts-in-sets`). What is open in a set stands on a short list with its reason: five a ready form writes, five that open by a name of their own.
- **Older gaps it found, cured in the same two places** (no ready form writes one): on a button and in price rules `taxCode`; what goes out after its booked end (`late`); on a paper linked tables, worked-out figures, a linked record's field, codes, labels and ending customer links; `pricedLines`; `beforeApproval` of line stock; and of an approval `argumentFields`, `changes`, `whileIn`. A set that holds one of them is now refused at once, by the database too.
- **A press sent again** after its answer was lost no longer says that nothing was made, whatever answers the source got since, and says no count of lines left behind: today's lines are not those of the press.
- **The reader rung** is also asked for a date with a time on a button that makes one for each line or linked record, or has a line of its own.
- **The approver reads into which field each thing goes,** on a button that has one of the new parts. An older button's text is to the letter what main writes (compared with main's own program).
- `raisedTable` says why the mark names the first list only, and when that must change. The clause in `line-totals.ts` looks at all lists; no test can tell it from before, as the check above it refuses first.

## What is new on the button
- **More lists** (`moreLines`, up to 8 with the first), each from one list of the source into one of the new record; at most 100 lines over all of them, as before for one.
- **Chosen lines** (`only`): the lines with these answers in one choice of theirs.
- **Choices** (`answers`): which answer there each answer becomes, on the record and on lines. **Addresses** (`addresses`) of the record, whole; the new one has a revision of its own. Lines have no addresses on this platform. **Dates with a time** (`moments`) also beside lines and on lines, both by the company's calendar.
- **An answer that is added later** has no partner yet. The approver of that change reads so, the press refuses a record that holds it, and a form of its own ("What the answers become") gives it one (`kind: answers`). The design is refused when the button is made or changed, not when an answer is added: else no company could add one.

## The three dangers
| Danger | What stops it |
|---|---|
| Half of the lines stay after an error | One transaction: record, list after list, then the totals once. |
| A line stands in both lists | The design: two lists from the same lines go by the same choice and share no answer; two buttons that make the same type share no list. The press: how all lines stand is read before the lists and again under the lock; a line changed, added or gone in between makes nothing. This now holds for every button that copies lines, also the older ones. |
| Two presses make two | The lock of the source and its mark in the once-store, unchanged. |

A line in none of the lists stays behind, and the press says how many. "One for each linked record" copies all lists of that record's own button, as it copied the one.

## One way of writing lines
There is no second writer. The brief names the writer of LINES-AT-ONCE-1 (`record-with-lines.ts`), which asks for **the person's own right** on every line type. A button has a right of its own, copied from the create of what it makes; sent through that writer, people who have the button today would lose it. Both meet below: the same values, checks, limits and insert. So the button's one line step (`insertCreatedLines`) is called once for each list. It learned from the create to take a date with a time, by the create's own function (`resolveDateTimeInput`). `line-fill.ts` adds to a record that is there; it was not needed.

## Reused and touched
`document-generation.ts`, new beside it `created-lists.ts`; `docgen-copied-lines.ts`, `docgen-capability-executor.ts`, `module-runtime-interpreter.ts` (the lines of a raised record have several tables), `docgen-credit.ts` (the new shape), number series locks, goods read through two buttons (two lists into one table: not known, refused as before), what a design writes. Reader rung 309, provisional, asked only by such a button. **For the join:** with A1 it should meet only in the shared lists (reader rungs, migration number, closed parts); A1's branch was not read. A6 and B5 build on `created-lists.ts`.

## Checked
- **PostgreSQL, on made-up types.** `button-lists` (12 cases) as before: everything to its own place, nothing after an error, three presses make one, a line that changes sides, 100 lines, a second company. `button-lists-edges` (new, 9 cases): a line added and a line taken away between the readings; an older button refused once and pressed again; a press sent again after answers changed (red without its cure); one bad record among the linked ones; a list of steps where one step goes back and is passed over, and one where the press fails and nothing happened; taken back and pressed again; the hour that comes twice, while the missing one cannot be typed on a source; a person with the button's right and none on the lines; money in two currencies, units and stock in two lists at once, each taking its own from stock. `button-lists-clicks` in a real browser.
- **Closed parts:** the walk through both lists was red with the same twenty names in the program and in the database, now green; each new part in a set beside a new field, by form and by assistant, with everything opened.
- **40 PostgreSQL files** green: those three, `docgen-raise`, linked records, one bill for sections, undo, sign-in kinds and sets, every page where a form waits for a yes, role ticks, links, stock holds, grants, migrations, trust-substrate.
- **204 unit files** that draft, show, replay or bind buttons, totals or closed parts: 2,688 green, one red, cured: rung 309 was missing from the list of all reader numbers in `line-host`. The guard on document names was red as well: the three readings of a line table now share one look-up, and the files about it were run again. Both were from the first round.
- **Controls:** all seven of this packet run red and restored, two of them new, and `as-closed-sql` and `dfs-line-company-dropped` (lines of another company; its line moved) too. The first of these and 21 others that name the text of `staff_part_waits` point at 0420; those 21 were not run again, their text is the same. `as-closed-sql` left the list of controls nobody can classify.
- Both type projects, the declaration build, lint, prettier, boundaries, document names, language coverage, shipped release, `regen-shared --check`, `check-expected-red.sh`; the schema picture: two functions differ from main.
- **Architecture:** 542 green, six red for the sandbox alone: a real Docker (`dependency-boundaries` three, `repository-hygiene` one) or a user who is not root (`test-lock-observability` two).
- **How long a press takes** was measured in the first round (100 lines: 337 to 426 ms, before 334 to 429) and not again; a retry now does one small query less.
- Not checked: no live model wrote a draft. The whole suites are the full run's.
- **For the join:** build both functions again from their last text of that day; `staff_part_waits` stands whole in 0420, with the row 0419 puts in.

## Limits
- Not built: files (A6), asking price or free again (B5), several lists for "one record per line". A built-in type takes only what it took.
- The two lists of one source table differ by one choice; a line cannot be split over two lists.
- What a button copies is chosen by who makes it and read, field by field, by who approves it, as before.
