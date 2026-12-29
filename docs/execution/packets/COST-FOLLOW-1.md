# COST-FOLLOW-1 — a hidden cost stays hidden wherever the design copies it

Status: BUILDING
CI tier: pull request
Branch `packet/COST-FOLLOW-1` from main `5d5a975ddf`. Critical, small: who sees a cost. No right, role, grant, migration, reader number or kind of change is new. It joins batch 287.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** Nothing is built that a company sees: an engine's list of what the blocks of a design write, which names no record type, document or page. The proof is on kilns and firings, made up in the test.

## In plain words
A step of an action can add a line to a record, with an amount of what the record has booked. Where that amount came from what an item costs, or from the price agreed with a customer, a person who may not read those read it on the line and in every total over it. Now it is withheld there like the amount it came from, with the words of today. What the step writes is the same, whoever presses it.

## What was built
1. **One list**, `packages/canonical-model/src/design-writes.ts`: every way a design writes into a field, from another field (`copiesFromFields`) or as a value that stands in the design (`fixedValues`). Each entry has the field written (`to`), where it comes from (`from`) or the value (`value`), what does it in words (`by`: the button “Take back”), the record type it stands on where the design names it (`on`), and `charged` for what a bill charges and says. Its order is its own, whatever the order of the design.
2. It reads a design as authored, any older one, and a running release (`releaseDesign`); a test holds the two to the same answer.
3. **`agreed-prices.ts` asks it and has no list of its own.** Its exception stands there, not in the list: nothing `charged`, nothing on an invoice or its lines, and only fields a company added.
4. Beside the added line, these are now followed as well: a line made of the record itself, a quantity that is missing, the plain numbers of a fill, the record of an exchange, a page button that starts an input from a field, a price typed in another unit, the date of a record that follows.
5. Totals added up when read are followed over a copied amount too, not only over one that starts from another record.

## A test that cannot forget (`test/unit/design-writes.test.ts`)
Every step of the catalogue, every kind of change, every section of the language, every part of an action and of a step, every target of a button, every value of an added line and every place whose name says that it is written into is either on the list or stands in the test with its reason. The recorded example of each kind of change is applied: one that writes and is called exempt is red, and the other way round.

## How `outside-costs.ts` moves onto it (packet/OUTSIDE-1-DOOR, at its join)
- `writesOf` goes. `copies` of `costPartsOf` is `copiesFromFields(def)` without `charged`, for what a bill charges is what the customer pays; the words of a bill's line are `charged` too, and that lane follows them today: take those whose `to` is a text, or drop the filter for them.
- `fillsOf` takes `designWrites(def)` for its second half: `{ to, by: 'from' in one ? { copiedFrom: one.from } : { setTo: one.value } }`. The words `by`, `on` and `charged` stay out of the digest, as now.
- The list has more than that lane's walk: starting defaults, tax code, kind, currency and customer of a bill, stamps, due dates, links of an added line, the ways under 4 above. Its digests change once at the join; nothing is signed in a real company yet.
- `outside-door` names no further way in its record beyond the five it cured; they are all here.

## Decisions, one line each
- An added line with a price the person may not read is still written right, and nothing new is refused at the step.
- A paper prints a required amount or is not made: who may not read it is refused with today's sentence, as for every withheld field.
- A button that starts an input from a withheld field makes that input withheld too, as a button that makes a record always did.
- What a company's own code writes stays unknown, as the approver and the form say.

## Controls
- New: `added-line-tells-no-cost`.
- Older, repaired because their line moved: `ext-agreed-price-copied-by-a-button`, `jg-cost-price-followed-onto-lines`, `start-tells-the-cost-in-a-total`. Each still makes its own claim red.

## Filed
- **A kept paper opens for staff with the general right to a record's files as it was printed**, costs and agreed prices included, whoever made it. ROLE-PDF-1 decided that nobody loses a paper they could open; it is so for every withheld amount and not only for an added line. Seen in the PostgreSQL run of this packet. For the owner or the orchestrator to rule on.
- **A step, button or fill that was taken off** leaves its amounts stored, and only starting values are remembered from older releases (`former-starting-values.ts`): such a copy is then shown. Older than this packet, for buttons and fills too. The list can answer it, for it reads old designs.
- A notice says a record's title and fixed words, never an amount; so no case for it.

