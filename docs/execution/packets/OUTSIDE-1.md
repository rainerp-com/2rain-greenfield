# OUTSIDE-1 — Show outside, Outside page, and the preview for staff

Status: BUILT, slices 1 to 3 of 9 (light gates in lane; the full CI has not run)
CI tier: pull request
Branch `packet/OUTSIDE-1` from main 8cbfe2c74a, on the side; in no batch and no queue. Design:
`docs/design-notes/OUTSIDE-1.md`. No migration, permission, grant, role, account, dependency or outside
service. Surface reader 273 is provisional: open branches use up to 282, so it is renumbered at the join.

## What a company gets
- **Show outside** (`declareOutsideView`): on any record type, to everyone or to the customer it belongs to: which
  fields, picture, fields of the records its links name and of its lines, in which stages, only with a chosen yes.
- **Outside page** (`declareOutsidePage`): a page with a name, up to eight texts and up to sixteen parts in
  order: words, a view as cards or as a table, a button to another page. By hand, or written by the assistant.
- **See it as it stands now**: staff open a page, a view or one record with its lines, also as one customer.

**No site or portal exists yet.** Nobody outside can open anything and nobody gets a right.
## Claims
1. A design without them, or with them taken off again, has the same bytes.
2. What everyone sees needs stages or a yes-or-no field. A page for everyone never holds a customer's view.
3. An item's standard cost is never offered, nor what is worked out, started or copied from it, on a record, a
   line or a linked record; nor a field that holds another record's number, as papers know them, nor what a price
   rule notes beside a price. **No other cost is known** (Limits): the approver reads the name of each field and
   link, every word on a page, and all of a page that is taken off.
4. A field, stage, link, view or page that is shown cannot be taken away first; the sentence says what to do.
5. The preview shows a person no more than the application does: own records stay own, also in a type of all
   companies; a type seen by a tick of a role, or a yes that is hidden from them, is not answered.
6. What is kept from the person, failed or took over ten seconds is never told as "nothing here": also lines of
   which they see only their own, a linked record that is not theirs, and lines whose number is hidden.
7. Naming a page anew never takes it off; its address stays. The form proposes what the assistant does.
   **A picture** comes only from a files field that keeps one file, by the file route and the person's own rights.
8. A record is shown by its address only where the view shows it; else the answer is that of one that is not there.
   Lines and linked records are read by their ordinary lists with the person's own rights, linked ones by the
   reader of papers, up to a hundred in one read. No amount of a linked record is offered.
9. In the real sign-in both kinds stay closed until their own review; an older program refuses such a release.

## RULE ZERO
No record type, page or document is named in the code; the proof is on made-up types. The drawing
(`outside-page.ts`) goes by the kind of each part and stands under `general` in `general-blocks.baseline.json`
with its two addresses. No catalogue was added. Why it is not a role's first page: design, section 4.

## Also touched
- The assistant's first call is at its 16,384 limit on main, so the first lines of two other kinds are shorter.
  **The next new kind of change meets the same limit.** Linked records left the first call as it was.
- Customer B: the release is the same. Three digests of what Customize offers moved, by these kinds alone.
- `dueStorage` takes a type of all companies when asked to. Upgrades know a view and a page. Papers share two
  functions of their linked reader, and the name of a link moved into the model.

## Controls
None are declared as expected-red yet; the first come with slice 5. Taken out by hand, each made its own test fail.
Database: own records of all companies, a ticked type, the right to files; the address trusted, no customer chosen,
lines not kept to their record, a hidden field, refused, failed or cut lines, a hidden line number; a linked record
kept or failed told as empty, one read per linked record. Without it: copies and copies of copies, record numbers,
price notes, linked costs, gone links. Another company's record is refused twice; neither was taken out alone.

## Gates (laptop)
- Typecheck of the whole repository, eslint and prettier on touched files, `regen-shared --check`, language coverage: clean.
- PostgreSQL: `outside-preview` 19 of 19 (over HTTP); `paper-names` 18, `paper-names-issued` 3, `linked-paper-signed` 6, `role-reads` 12.
- `outside-page` 13, `outside-view-customize` 29, `job-gaps-276` 11, `paper-names` 12, `role-reads` 23, all pass;
  registries, assistant gates, form, customer B, upgrade cases of both kinds, architecture files: green.
- Beside every other block, before lines and links: 1,834 of 1,834; only the link under Limits is refused.
- Looked at in Chromium at 1280 and 390 wide, with invented records. **Not run:** the full CI, the rest of `customization-upgrade`, the signed-in browser suite, the demo by hand.

## Review
Slices 2 and 3, pictures, and lines were each read once (revise). All was fixed but two things left for before
outsiders use it (design, section 10) and the costs below. **Linked records have not been read by anybody else.**

## Limits
- The repository states which fields are costs only for an item's standard cost. "Actual cost" and "Actual received
  unit cost" of receipt lines and "Unit cost" of bill lines **are offered**, and so is a cost a company typed.
- What a company's own code writes from a cost cannot be followed. A linked field is one link away; lines that hold
  their item as a number, not as a link, show none. No change can hide a line number today: tested by a changed answer.
- One can look as one of the first 50 customers; a part shows 24 records, a record 100 lines, and says if more.
- A picture is sent as large as it was put in. A type with two sets of stages is not offered. "May be changed
  later" on the link to the customer and a view by that link refuse each other, with a sentence (slice 7).

## Undo: take the page or the view off, or roll the release back. Test (five minutes, in the demo):
1. Customize, a type you made: add a yes-or-no field "Show on the site". Approve, activate, say yes on two.
2. "Show outside", that type, to everyone: a name, two fields, "Show on the site". Approve, activate.
3. "New page for everyone": a name, a first text that begins with "# ", then text 1 and the view as cards.
4. Open that page again in Customize and press "See it as it stands now". Say no on one record and look again.
