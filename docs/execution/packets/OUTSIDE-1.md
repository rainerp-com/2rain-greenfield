# OUTSIDE-1 — Show outside, Outside page, and the preview for staff

Status: BUILT, slices 1 to 3 of 9 (light gates in lane; the full CI has not run on it)
CI tier: pull request
Branch `packet/OUTSIDE-1`, joined with main 002999c562 (batch 284, screens); in no batch and no queue. Design: `docs/design-notes/OUTSIDE-1.md`.
No migration, permission, grant, role, account, dependency or outside service. Surface reader 300 is provisional:
main has up to 283 and open branches up to 290. It stands in one place, `outside-view.ts`, for the last join to change.

## What a company gets
- **Show outside** (`declareOutsideView`): on any record type, to everyone or to the customer it belongs to: which
  fields, picture, fields of the records its links name and of its lines, in which stages, only with a chosen yes.
- **Outside page** (`declareOutsidePage`): a name, up to eight texts and sixteen parts in order: words, a view as
  cards or a table, a button to another page. By hand, or written by the assistant.
- **See it as it stands now**: staff open a page, a view or one record with its lines, also as one customer.
**No site or portal exists yet.** Nobody outside can open anything and nobody gets a right.
## Claims
1. A design without them, or with them taken off again, has the same bytes.
2. What everyone sees needs stages or a yes-or-no field. A page for everyone never holds a customer's view.
3. An item's standard cost is not offered, nor what the design works out, starts or copies from it, on a record, a line
   or a linked record; nor another record's number, nor what a price rule notes beside a price. **Nor what once held
   such a cost** in any release that was live, walked in order: saving such a view is refused with what put the cost
   there; one that stands is told in its form and in the preview. A price with a mark-up is offered. **No other cost is
   known** (Limits): the approver reads each name, and once more **every amount that goes out**, by its type.
4. A field, stage, link, view or page that is shown cannot be taken away first; the sentence says what to do.
5. The preview shows a person no more than the application does: own records stay own; a type seen by a tick of a
   role, or a yes that is hidden from them, is not answered. A role in one company lifts nothing of all companies.
6. What is kept from the person, failed or took over ten seconds is never told as "nothing here": also lines of
   which they see only their own, a linked record that is not theirs, and lines whose number is hidden.
7. A page named anew stays. The form proposes what the assistant does. **A picture** comes only from a files field for one.
8. A record is shown by its address only where the view shows it; else the answer is that of one that is not there.
   Lines and linked records are read by their ordinary lists with the person's own rights, linked ones by the
   reader of papers, up to a hundred in one read. No amount of a linked record is offered. **On a customer's page** a
   linked record of a type with links to a customer is shown only if one is filled, and all that are name this one.
9. In the real sign-in both kinds stay closed until their own review; an older program refuses such a release.

## RULE ZERO
No record type, page or document is named in the code; the proof is on made-up types. The drawing goes by the kind
of each part and stands under `general` in `general-blocks.baseline.json`. No catalogue was added.

## Also touched
- The assistant's first call is at its limit, so two other kinds have shorter first lines. **The next kind meets it too.**
- Customer B: the release is the same. Digests of what Customize offers and says moved, by these kinds alone.
- `dueStorage` takes a type of all companies when asked to. Upgrades know a view and a page. Papers share two functions
  of their linked reader. A form can hold a note, and what a kind offers may ask what former releases say (`DesignPast`).

## Controls
None are declared as expected-red yet. Taken out by hand, each made its own test fail. Database: own records, a ticked type,
files; the address, no customer, lines of another record, hidden, refused, failed or cut lines, a hidden number; a linked
record kept or failed told as empty, or read one by one; five reads of all companies; time after the last read. Without it:
copies, exchanges, bills, one percentage, amounts named, record numbers, price notes, linked costs, gone links.
Former costs, without it: carried on, buttons, fill, step, exchange, bill, mark-up, the saved change; on the database: offers
kept over a rollback, the preview's word, the refusal. Another customer: by a record's link, a line's, itself, none, several.
## Gates
Laptop, after the join: 30 unit files, the page measured at 390 and 768; after its colours, the colour rule and measure.
Cloud: PostgreSQL `outside-preview` 30/30, `outside-former-costs` 4/4, `role-reads` 12/12; units `outside-page` 13,
ledger 24, `customization` 80, `-upgrade` 149, `-ai-draft` 18; coverage, typecheck, eslint, prettier, regen: green.
Shards 850, 851 left a gap: now 848, 849 (open branches use these too: the last join renumbers). Reachability 25/25.
Architecture 469 of 474 before that; **four need a real Docker:** the three "matrix pre-lock guard / refuses to start"
tests and "matrix lock and legacy-process waits fail busy". Not run since the join: pairs of blocks, Chromium, full CI.
**RED, not changed: `check-expected-red.sh`**, `SERVICE-DUE-1` `due-company-boundary` (company separation) quotes a
line this packet rewrote (`dueStorage`). Tried unpushed: the check is OK and the control runs red, restored 15/15, with
``"original": "entity.legalEntity ? `${alias}.legal_entity_id = $1::uuid`"`` and
`"replacement": "entity.legalEntity ? '$1::uuid IS NOT NULL'"`. **Put this in before the full CI.**
## Review
Each part was read once (revise) and fixed, but for design section 10 and the Limits. Former costs, other customers: unread.
## Limits
- **Offered, and guarded only by the sentence about amounts:** "Actual received unit cost" of receipt lines,
  "Unit cost" of bill lines; "Unit price" of a purchase line, which its form fills with the standard
  cost (it is agreed with that supplier); a cost somebody typed or a company's own code wrote (a calculation, a
  rule, a workflow). One in a text or a whole number is not named. Going live and rolling back do not ask about former costs, nor does the compiler: it sees
  one design. The first walk after a start took 10 s for 300 made-up releases of 2 MB, 0.01 s after that.
- "Held for record" and "Held for line" of a reservation are offered, though they hold record numbers. Totals added up
  when read are not, nor a type with two sets of stages. A linked field is one link away; an item held as a number has none.
- One can look as one of the first 50 customers; a part shows 24 records, a record 100 lines, and says if more. A picture is
  sent as large as it was put in. "May be changed later" on the link to the customer and a view by it refuse each other.
## Undo: take the page or the view off, or roll the release back. Test (five minutes, in the demo):
1. Customize, a type you made: add a yes-or-no field "Show on the site"; make it live; say yes on two. "Show outside",
   that type, to everyone: a name, two fields, "Show on the site"; make it live. "New page for everyone": a name,
   text 1, and the view as cards; make it live.
2. Open it again in Customize, press "See it as it stands now". Say no on one record and look again.
