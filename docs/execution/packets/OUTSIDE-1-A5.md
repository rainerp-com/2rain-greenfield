# OUTSIDE-1-A5 — A button that makes a record with several lists of lines, choices, addresses and dates

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A5` from `origin/main` f8fca1f721. Row A5 of `OUTSIDE-1-SITE.md`, sections 11 (points 1, 2, 4) and 16. **Critical**: the posting interpreter's create, a migration.

## FOR THE OWNER
- **No new login, role, right, table or setting, and nobody may do more than before.** The schema picture differs in one place only.
- **One changed function,** `staff_member_closed_part` (migration 0420, number provisional): the list of what a signed-in person may not send for review yet. It gets five lines more and gives nothing.
- **What stays closed:** a button with several lists, with chosen lines, with copied choices or with addresses. Each waits in the real sign-in under a word of its own (`moreLines`, `only`, `answers`, `addresses`); dates with a time wait under `moments`, as before. No company, seed or demo gets such a button.
- **What a company can do once it is open:** one button makes, say, an order from a request: the lines to hire go into one list, the lines to sell into another, with the address, the dates and the choices. All of it is made, or nothing.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button "makes a record from this one" (`documentGenerations`, `create`), widened. No new block, page or change kind. It reads the design of any two types; the tests stand on made-up ones (zibbet, quillon, gaffle).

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
- **PostgreSQL, on made-up types** (`button-lists`, 12 cases): everything goes to its own place; an error in the last list leaves nothing, and the record can be made after it is put right; three presses at once make one; the same press sent again answers the same; a line that changes sides between two readings makes nothing; an answer without a partner refuses; 100 lines yes, 101 no; a second company; each part closed in SQL; three lists for each linked record. **By clicking** (`button-lists-clicks`, a real browser): made in Customize, refused when both lists take the same lines, pressed, read, an answer given another partner.
- **27 neighbours** green: older buttons (`docgen-raise`, all 27 cases), linked records, credits, orders, goods, stock steps, copies, templates, undo, sign-in, `staff-open-kinds`, grants, migrations, trust-substrate. For a button of before the shape, bytes, offers and approver's text are the same; the pins of the assistant's guidance and schema are taken again.
- **Controls** (`OUTSIDE-1-A5.expected-red.json`), each run red and restored: half of the lines stay; a line in both lists while read; two lists share an answer; two presses make two; chosen lines open for staff. Two older ones name the text of today and were run red too; 22 that change the list of closed parts point at 0420, same text, not run again.
- Both type projects, the declaration build, lint, prettier, boundaries, document names, `regen-shared --check`, `check-expected-red.sh`, language coverage, shipped release, schema picture (one function differs). Over 90 unit, integration and assistant files that draft, show, replay or bind buttons.
- **Architecture:** green but for what wants a real Docker (`dependency-boundaries` three cases, `repository-hygiene` one) or a user who is not root (`test-lock-observability`, stopped here, its other cases not seen).
- **How long a press takes** (sandbox): 100 lines in one list 334 to 429 ms before, 337 to 426 ms now; 100 lines in three lists 317 to 381 ms. The list of offers in Customize takes no longer.
- Not checked: no live model wrote a draft; the assistant uses the same builder as the form. The whole suites are the full run's.

## Limits
- Not built: files (A6), asking price or free again (B5), several lists for "one record per line". A built-in type takes only what it took.
- The two lists of one source table differ by one choice; a line cannot be split over two lists.
- What a button copies is chosen by who makes it and read, field by field, by who approves it, as before.
