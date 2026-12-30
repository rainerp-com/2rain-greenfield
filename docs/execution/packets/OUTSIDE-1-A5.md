# OUTSIDE-1-A5 — A button that makes a record with several lists of lines, choices, addresses and dates

Status: BUILDING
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
`document-generation.ts`, new beside it `created-lists.ts`; `docgen-copied-lines.ts`, `docgen-capability-executor.ts`, `module-runtime-interpreter.ts` (the lines of a raised record have several tables), `docgen-credit.ts` (the new shape), number series locks, goods read through two buttons (two lists into one table: not known, refused as before), what a design writes. Reader rung 309, provisional, asked only by such a button. **For the join:** A1 touches none of these; A6 and B5 build on `created-lists.ts`.

## Checked
CHECKED_HERE

## Limits
- Not built: files (A6), asking price or free again (B5), several lists for "one record per line". A built-in type takes only what it took.
- The two lists of one source table differ by one choice; a line cannot be split over two lists.
- What a button copies is chosen by who makes it and read, field by field, by who approves it, as before.
