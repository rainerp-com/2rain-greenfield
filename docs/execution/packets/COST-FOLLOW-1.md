# COST-FOLLOW-1 — a hidden cost stays hidden wherever the design copies it

Status: CODE FINAL (again: the four points of the read at `b6b2112f13`, REVISE, are cured; the same reader reads that difference)
CI tier: pull request
Branch `packet/COST-FOLLOW-1` from main `5d5a975ddf`. Critical, small: who sees a cost. No right, role, grant, migration, reader number or kind of change is new. It joins batch 287.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** Nothing is built that a company sees: an engine's list of what the blocks of a design write, which names no record type, document or page. The proof is on kilns and firings, made up in the test.

## In plain words
A step of an action can add a line to a record, with an amount of what the record has booked. Where that amount came from what an item costs, or from the price agreed with a customer, a person who may not read those read it on the line and in every total over it. Now it is withheld there like the amount it came from, with the words of today. What the step writes is the same, whoever presses it.

## What was built
1. **One list**, `packages/canonical-model/src/design-writes.ts`: every way a design writes into a field, from another field (`copiesFromFields`) or as a value that stands in the design (`fixedValues`). Each entry has the field written (`to`), where it comes from (`from`) or the value (`value`), what does it in words (`by`: the button “Take back”), the record type it stands on where the design names it (`on`), `charged` for everything a bill button writes, and `amounts` for the amounts of a fill. Its order is its own, whatever the order of the design.
2. It reads a design as authored, any older one, and a running release (`releaseDesign`); a test holds the two to the same answer.
3. **`agreed-prices.ts` asks it and has no list of its own.** Its exception stands there, not in the list: nothing `charged`, nothing on an invoice or its lines but the amounts of a fill, and only fields a company added. A fill's approver was told that such an amount is hidden on every line; the first version showed it on invoices, which main never did.
4. Beside the added line, these are now followed as well: a line made of the record itself, a quantity that is missing, the plain numbers of a fill, the record of an exchange, a page button that starts an input from a field, a price typed in another unit, the date of a record that follows.
5. Forms and tasks of a page are on the list: what a field of a document form starts from or is filled with (`defaultFrom`, `derived`, by the header, from a price table), and what each step of a task writes, straight or by an input. So are the links, numbers and words the engine fills in for an exchange, a clock start, a price rule, a typed unit and the plan of what to make.
6. Totals added up when read are followed over a copied amount too, not only over one that starts from another record.

## A test that cannot forget (`test/unit/design-writes.test.ts`)
Every step of the catalogue, every kind of change, and every part of the language, of an action, a step, a button, a form and a task is either on the list or stands in the test with its reason. The recorded example of each kind of change is applied: one that writes and is called exempt is red, and the other way round.
- **Its names are compared with what `designWrites` gives:** one design has an example of each place that is written into, by kind of button and of bill, and each must come out. Each of the 127 writes and sources in `design-writes.ts` was taken out once: 127 times red.
- **Main's answer against ours:** what main followed stands in the test word for word, and one design has every way, on a record and on an invoice. Nothing main withholds is shown. More is withheld on a record: an added line, an exchange, plain numbers of a fill, a button and a form of a page, a task, an own line, what is missing, a typed unit, a delivery address, a date that follows. On an invoice only the last two, for the design names no record type there.

## How `outside-costs.ts` moves onto it (packet/OUTSIDE-1-DOOR, at its join)
- `writesOf` goes. `copies` of `costPartsOf` is `copiesFromFields(def)`, leaving out only what goes into the amount the invoice bills (`to` is the `lines.amountFieldId` of its open item). Every other copy stays followed, `charged` or not: a mark-up copied onto the invoice line tells the cost beside the price.
- `fillsOf` takes `designWrites(def)` for its second half: `{ to, by: 'from' in one ? { copiedFrom: one.from } : { setTo: one.value } }`. The words `by`, `on`, `charged` and `amounts` stay out of the digest; `by` stays on the copies, for `costsAfter` names it.
- The list has more than that lane's walk: starting defaults, tax code, kind, currency and customer of a bill, stamps, due dates, links and numbers the engine fills in, the ways under 4 and 5 above. Its digests change once at the join; nothing is signed in a real company yet.
- The further ways that lane names in its record (links of an added line and of an opened record, its number, what is missing, the unit, stamps, links back, the words and the name of a draft) are all on the list.

## Decisions, one line each
- An added line with a price the person may not read is still written right, and nothing new is refused at the step.
- A paper prints a required amount or is not made: who may not read it is refused with today's sentence, as for every withheld field.
- A button that starts an input from a withheld field makes that input withheld too, as a button that makes a record always did.
- What a company's own code writes stays unknown, as the approver and the form say.

## Controls
- New: `added-line-tells-no-cost`, `filled-cost-stays-withheld-on-an-invoice`.
- Older, repaired because their line moved: `ext-agreed-price-copied-by-a-button`, `jg-cost-price-followed-onto-lines`, `start-tells-the-cost-in-a-total`. Each still makes its own claim red.

## Filed
- **A kept paper opens for staff with the general right to a record's files as it was printed**, costs and agreed prices included, whoever made it. ROLE-PDF-1 decided that nobody loses a paper they could open; it is so for every withheld amount and not only for an added line. Seen in the PostgreSQL run of this packet. For the owner or the orchestrator to rule on.
- **A step, button or fill that was taken off** leaves its amounts stored, and only starting values are remembered from older releases (`former-starting-values.ts`): such a copy is then shown. Older than this packet, for buttons and fills too. The list can answer it, for it reads old designs.
- The copies are worked out up to three times for each release and choice of shown prices, then kept. The parts lines of the plan of what to make get item and quantity from the item flow, which the list does not name; neither can be a cost.
- A step or a page button that copies a cost does not say on its form that the field is then hidden on every line; a fill does.
- A notice says a record's title and fixed words, never an amount; so no case for it.

## What ran (sandbox, Node 22.22.2, PostgreSQL 16)
- **The proof, `test/postgres/added-line-costs.test.ts`:** a person without costs, without price lists, and without both, through the record, its total, a list, search, sorting, the page, a download, a report, a printed paper and the step itself. Without the cure (the line of the control taken out) 9 of its 10 cases are red; with it all 10 are green.
- **PostgreSQL neighbours, at the first version, 0 failed:** `starting-values-rights` 2, `starting-values-agreed`, `item-cost-hidden`, `role-shown-prices`, `role-reads`, `lost-unit`, `job-gaps-276` 6, `job-gaps-276-rights`, `customization-validation-record-button`, `opened-fills`.
- **Unit, at the first version:** `design-writes` 8, `agreed-prices`, `job-gaps-276`, `starting-values`: 37. The other files that speak of withheld values: 653 green; 5 were red because the run lacked `ICU_TIMEZONE_FILES_DIR`, and with it `staff-services` 12 and `staff-provider-key` 3 are green.
- **Controls:** the new one and the three repaired, red and restored.
- **Speed:** `page-budget` once, green.
- Types in both parts, eslint and prettier of changed files, `regen-shared --check`, `check-expected-red.sh`.
- Architecture: `repository-hygiene`, `test-reachability`, `type-check-parts`, `ci-tiers`, `general-blocks`, `request-runtime-view-boundary`, `dependency-boundaries`, `merged-steps`, `canonical-contracts-purity`: green but for four that need a real Docker or a user who is not root: the three "matrix pre-lock guard" and "matrix refuses to start" tests, and "matrix lock and legacy-process waits".
- **For the four points of the read, on the last program text:** `added-line-costs` with a new case (a fill copies a cost onto an invoice's lines: withheld there, also where a person typed it, in the record and the list, while what is charged is shown), 11 of 11 cases; the neighbours `job-gaps-276` 6, `job-gaps-276-rights` 4, `starting-values-rights` 2, `starting-values-agreed` 7, `item-cost-hidden` 16, `role-shown-prices` 9; unit `design-writes` 13, and `agreed-prices`, `job-gaps-276`, `starting-values`, `role-reads` 52; types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; architecture `general-blocks`, `canonical-contracts-purity`, `test-reachability`, and `dependency-boundaries` without its tests that need a real Docker; both controls of this packet and `jg-cost-price-followed-onto-lines` (its line moved again) red and restored; `page-budget` once, green.
- The list now takes about 6 to 11 ms on the shipped design (478 writes).

## Not verified
- The rest of the PostgreSQL set, integration, the browser and the pairs of blocks: GitHub's. The new shard is `postgres-850`, to be numbered again at the join.

## Test it yourself
1. Customize: give a bookable record type an amount that starts from an item's standard cost, and let an action of the record that books it add a line charged at that amount.
2. As the owner, book one, hand it over and press the action: the line and the total show the amount.
3. Sign in as somebody without the right to supplier bills and open the same record: the line is there, and the amount and the total are named as not shown to you.
