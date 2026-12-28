# OUTSIDE-1 — Show outside, Outside page, and the preview for staff

Status: BUILT, slices 1 to 3 of 9 (light gates in lane; the full CI has not run)
CI tier: pull request
Branch `packet/OUTSIDE-1` from main 8cbfe2c74a, on the side; in no batch and no queue. Design:
`docs/design-notes/OUTSIDE-1.md`. No migration, permission, grant, role, account, dependency or outside
service. Surface reader 273 is provisional: open branches use up to 282, so it is renumbered at the join.

## What a company gets
- **Show outside** (`declareOutsideView`): on any record type, to everyone or to the customer it belongs to:
  which fields, which picture and which fields of its lines, in which stages, only records with a chosen yes.
- **Outside page** (`declareOutsidePage`): a page with a name, up to eight texts and up to sixteen parts in
  order: words, a view as cards or as a table, a button to another page. By hand, or written by the assistant.
- **See it as it stands now**: staff open the page or the view (`/?outside=…`), also as one customer. In a view
  with lines the name of a record leads to that record alone, with its lines in a table.

**No site or portal exists yet.** Nobody outside can open anything and nobody gets a right.

## Claims
1. A design without them, or with them taken off again, has the same bytes.
2. What everyone sees needs stages or a yes-or-no field. A page for everyone never holds a customer's view.
3. An item's standard cost is never offered. **A field a company made is not known to be a cost or a note**:
   the approver reads the name of each, every word on a page, and all of a page that is taken off.
4. A field, stage, link, view or page that is shown cannot be taken away first; the sentence says what to do.
5. The preview shows a person no more than the application does: own records stay own, also in a type of all
   companies; a type seen by a tick of a role, or a yes that is hidden from them, is not answered.
6. What is kept from the person, failed or took over ten seconds is never told as "nothing here".
7. Naming a page anew never takes it off. Its address stays.
8. The form starts from what stands, and proposes the same member as the assistant.
   **A picture** comes only from a files field that keeps one file, by the file route and the person's own rights.
9. A record is shown by its address only where the view shows it; else the answer is that of one that is not there.
   Lines are read by their ordinary list with the person's own rights; refused or failed is never "no lines".
10. In the real sign-in both kinds stay closed until their own review; an older program refuses such a release.

## RULE ZERO
No record type, page or document is named in the code; the proof is on made-up types. The drawing
(`outside-page.ts`) goes by the kind of each part and stands under `general` in `general-blocks.baseline.json`
with its two addresses. No catalogue was added. Why it is not a role's first page: design, section 4.

## Also touched
- The assistant's first call is at its 16,384 limit on main, so the first lines of `declareFirstPage` and
  `declareStartingValue` are shorter. **The next new kind of change meets the same limit.**
- Customer B: the release is byte for byte the same. Its three digests of what Customize offers moved by this
  packet's words alone: shown for each new kind, and for the lines with only that kind's file as it was.
- `dueStorage` takes a type of all companies when asked to. The form of Customize has a set of text boxes, and a
  link to what stands. Upgrades know a view and a page.

## Controls
None are declared as expected-red yet; the first come with slice 5. Taken out by hand, each made its own database
test fail for its own reason: own records of all companies, a ticked type, the right to files; and for lines the
address trusted, no customer chosen, lines not kept to their record, a hidden field, refused or failed lines.
Another company's and a colleague's record are refused twice (view, own read); neither was taken out alone.

## Gates (laptop)
- Typecheck of the whole repository, eslint and prettier on touched files, `regen-shared --check`, language
  coverage: clean.
- PostgreSQL: `outside-preview` 12 of 12 (over HTTP, also with one database connection).
- `outside-page` 13, `outside-view-customize` 22, `document-http` 8, on made-up types, all pass; registries, assistant
  gates, form, customer B, the upgrade cases of both kinds, the architecture files this touches: green.
- Beside every other block, before lines were added: 1,834 of 1,834; only the link under Limits is refused.
- Looked at in Chromium at 1280 and 390 wide, with invented records.
- **Not run:** the full CI, the rest of `customization-upgrade`, the signed-in browser suite, the demo by hand.

## Review
One read of slices 2 and 3 (revise): four things fixed, two left for before outsiders use it (design, section 10).
One of pictures (revise): three things, all fixed. **Lines have not been read by anybody else.**

## Limits
- One can look as one of the first 50 customers; a part shows 24 records, a record 100 lines, and says if more.
- A line that names its item only by a link shows no item: links are not offered, on a record or a line.
- A picture is sent as large as it was put in; smaller copies come before outsiders use it. No colours of the
  company, no request, basket or price for given days: later slices.
- A type with two sets of stages is not offered. "May be changed later" on the link to the customer and a view
  by that link refuse each other, with a sentence (slice 7).

## Undo
Take the page or the view off, or roll the release back. No record is touched.

## Test it yourself (five minutes, in the demo)
1. Customize, a record type you made: add a yes-or-no field "Show on the site". Approve, activate, say yes on two.
2. "Show outside", that type, to everyone: a name, two fields, "Show on the site". Approve, activate.
3. "New page for everyone": a name, a first text that begins with "# ", then text 1 and the view as cards.
4. Open that page again in Customize and press "See it as it stands now". Say no on one record and look again.
