Verdict: REVISE
Commit: 3a890a2e195ae19d7714551c60a3367b1a9a1bf2 (`packet/KIND-1`)

**For the owner.** The check before go-live now understands the ordinary blocks, and nearly all it says is true. One thing it leaves out without a word.

- **An example.** A bakery fills the lines of a bake from a recipe. Each line must have a price, which starts as the price of the flour. One flour has no price yet. "Fill lines" is then refused, and nobody can type the price there.
- The check says "nothing found" for that set-up. It should say it before anybody works with it.
- It is one cause in one place, and a small cure. It goes for every value or link of a filled line that must be there and is looked up.
- Eight other set-ups behaved on the database as the check said. No answer of the check changed for the worse.

## BLOCKING: a looked-up must on a filled line is left out in silence

`config-blocks-found.ts`, `musts` in `line fill`: `.filter((id) => id !== … && !started.has(id))` drops every must that starts by itself. The "looked up" statement asks only for a box where somebody can type it, on the form's own create. A fill has no form.

- RAN, W1 (a number) and W2 (a link): the check gives `holds` for all their types. On PostgreSQL the fill goes with a value there, and without one: `MODULE_STARTING_VALUE_REFUSED: Nothing in “Price of Flour”, and this field must be filled. Type the value yourself.`
- READ: the page does not warn either. `missingIn` in `line-fill-action.ts` leaves the same values out, so the person sees the table, says yes, and is refused then.
- By the bar: two designs of part 3 and a class (field, link, any source). That it is one line of code is said plainly; whoever counts it as one place has a SHOULD.
- **Design.** Ask for each started must of the target lines, copied or not: nothing where a fixed value stands behind it (`otherwise(kind=fixed)`); else `open`, "“Price” starts from “Flour”, which may leave it empty, and nobody can type it here", with the cure "make it a must there, or give a set amount". W1 and W2 can be its tests, each beside a copy with the value a must.

## 1. Twenty by chance

RAN `KIND-1-designs/draw.mts`: 35 places that state a need and 362 quiet keys (with "nobody is asked"); ordered by SHA-256 of the commit and the text, the first ten of each. Each was opened in the program (READ).

- **Needs, 10 right:** the link of a fill (3555), once only (9472 to 9487), held or with a yes, mark-up table of one company (12886), cap and unit left empty, a move that writes a code, agreed figures of a held record; `markSent` (`document-mark-action.ts` 112, 176; it does use the right of the Issue), a value from a chosen record, a record to choose.
- **Quiet, 10 right:** `catalogPricing.item.detailFieldIds` (read by the compiler alone), `resolvedValues.names.source` and `selectionPolicy.rowRange` (the last under `tiers`, which every such rule has and which is open), `outsidePages.address` and `parts.pageId`, `stockImpacts.item` (a failed read gives a sentence, `surface-composition.ts` 5404 on), and four of the document form (`listSurfaceId`, `recordId`, `headerFieldId`, `lineFields`).
- The reason "none of it has to be there" beside `resolvedValues` is true on a form and not in a fill: the fault above.

## 2. What went out of `open`

RAN: every place taken out was looked up in the tree of keys. None is gone; a key nobody named counts as "not known" by itself. READ: prices, `sourceByHeader`, `eligibility`, `within`, `create` and other conditions are open again under places of their own. Stated whole as far as I found, but for `lineFills` (above).
READ, a case that needs no cure now: a program of the company on the target lines may need a value that is not copied. No change of Customize writes `codeRings`, and without one the type is "not known".

## 3. Ten designs

Written and pushed with what I expected before the check ran (`9a0beb4a9`): `designs.mts`, `EXPECTED.md`. RAN `check.mts`: as I expected, the two silent ones too; but in W4 only the sketch is "not known", and I had expected the frame as well (the button stands on the sketch, so that is right). RAN `press.proof.mts`, all ten in one application on PostgreSQL 16: every press as expected (one I left open: the rent of a held stall cannot be changed), and 43 ways that the check gives, none refused.

| Wrong                                 | The check              | PostgreSQL                             |
| ------------------------------------- | ---------------------- | -------------------------------------- |
| W1, W2 looked-up must on filled lines | **nothing found**      | refused                                |
| W3 batch may stay empty               | a fault, by its name   | `lineFill.missingOperand`              |
| W4 a button copies a code said once   | not known, by its name | second press `MODULE_UNIQUE_VIOLATION` |
| W5 unit of a count may stay empty     | a fault, by its name   | `PROGRESS_UNIT_MISMATCH`               |

Right: R1 code, price and outside view; R2 fill and a link that stays; R4 a button and a looked-up fee; R5 held lines: nothing found, and they go. R3, a count: the cart "not known", as the record says. Customize or the compiler refused several other tries (a button that leaves out a must, a unique value that is looked up, a kept link that a button or a fill reads): those cannot be built.

## 4. `verdictsOf`

RAN on 34 designs, each with no company named and with two, the check of f1171c9661 beside this one: 1,896 answers, none differs; ways, possible acts and hints alike; no finding lost, 146 gained, all of the new kind. READ: `tell` only adds findings after the answers are taken. One SHOULD, not blocking: its key holds the other type, so `configChange` can call it "brought" when only the cause has moved.

## Not checked

The walk (somebody else), the lane's count over twelve designs, its 300 worlds, its PostgreSQL files but "a value that is looked up" (passed), browser pages. RAN: `config-ordinary`, `config-check`, `config-keys` unit tests, 56 of 56.
