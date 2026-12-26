Verdict: ACCEPT
0a352f14cb35f0c6874a0c898c85301134f06d79

Reread of the difference from 444142c3c, with the ruling in ad0050d3b. By reading alone; nothing was run. The blocking point is cured and nothing new blocks.

## The cure
- `staysUntold` is gone. `recordWithoutFields` and the whole of `packages/runtime/src/item-costs.ts` read again as on the base 3042aa2e4: a withheld field is left out whole and named as withheld. No fixed sentence was added, which the ruling allows.
- Fields are no longer known by an ending. What is withheld comes from the rules of the design, the live ones and those that were live before (`startTells`, `startingEvidence`). The words are hidden when the price, or any one place it is made of, is hidden.

## Every door for the stored words
| Door | Why nothing gets out |
|---|---|
| answer of a save, a button, a retry, steps in one press | all pass `#invokeOne`, which withholds the field whole; a record given to somebody else in that save shows nothing |
| page, form, list, export of a list | the field leaves the query before it is read; a form cannot write it either |
| search, sort, filter | built from the fields that are left; another part of the search key cannot match |
| "Changes" | the field is named as withheld and is in no value, so the old words of the change documents are left out too |
| report and its file | a report that names the field is withheld whole |
| assistant | reads and saves through the same two gateways |
| import | keeps a digest of the answer and names no value |
| paper, and the email that carries it | who may not see a printed field does not open the paper |
| approval card | proposed values are withheld by the same question |
| notes after a press | hold what a step stored of itself, never another field's value |
| refusals of a starting value | name fields and record types, no amount |

Papers through a link (PAPER-NAMES-1) and the words of a price list (PRICE-LIST-ANY-1) are not on this branch; they are read at the join.

## The test
A real save by a role without cost and price, on a record whose words read "Stays at 85.00 ... Since then: Cost 60.00 plus 25 %, which makes 75.00, 10.00 less". The office is shown to read them first, so the test cannot pass on empty words. The answer holds none of the figures and names cost, price and words as withheld; the record as it is read tells nothing either. The control lets the words through in the answer and is red for that sentence.

## The unrelated edit
Right: an empty optional amount with several places no longer refuses an edit of something else. One that a person empties in that save, and a new record, are answered as before.

## Owed before "code final" (no further read)
1. A test of the unrelated edit; none came with it.
2. The record was not touched: the limit (on a page nothing is said of a value that stayed to who may not see it), fifteen controls instead of thirteen, shard 621 (it says 618 to 620), and the gates with their counts.

## Filed
- At the join: run the same test once with the words of a price list ("The price is 0.125, more decimal places than this field keeps ...").

---

# Earlier: the reread of 444142c3c

Verdict: REVISE
444142c3c93ddf18fd9bcca78eeb7944b0d95fcc

Reread of the difference from d25dc13f3. By reading alone; nothing was run. The blocking point of d25dc13f3 is cured in both orders of the rules, and the three owed tests are there. The new sentence for people who may not see the amount opens one door to amounts; the cure is small. `I` is `packages/postgres-provider/src/module-runtime-interpreter.ts`, `S` is `packages/canonical-model/src/starting-value.ts`, both at 444142c3c.

## Blocking

**Who may not see a price or a cost gets both in the answer of a save.** `staysUntold` (end of `S`), used by `recordWithoutFields` (`packages/runtime/src/item-costs.ts:258`).
- It takes the stored words and replaces only their head ("Stays at 85.00"). MARKUP-1 writes more behind that head: `sinceThen` keeps the first words and adds the cost, the percentage and the new price. `basisOfTyped` keeps the "Stays at" head, so the two do meet.
- Scenario: a line has its own cost. Its price is that cost plus 25 %, otherwise the price of the item, and must be filled in. Without a cost it starts at 85.00 from the item. The item is changed to one without a price: "Stays at 85.00: it must be filled in. Nothing in ...". Later the office enters a cost of 60.00, and the words go on ". Since then: Cost 60.00 plus 25 %, which makes 75.00, 10.00 less than here ...". A person whose role sees neither cost nor price edits a remark. The answer of that save (`readBackWithoutGuardedFields`) now holds the cost, the percentage and 75.00, and "10.00 less than here" tells the 85.00.
- Before this difference the field was withheld whole, so this is new. A direct call and whatever reads the answer of a save get it. The page itself leaves the field out.
- With PRICE-LIST-ANY-1 it gets wider: the reason itself then holds amounts ("The price is 0.125, more decimal places than this field keeps, ... Price list ...").
- Reach: the first step needs a changed link, so today only what Customize lets change; LINK-SET-LATER-S3 opens it for all.
- Cure: never pass on a part of the stored words. Either withhold the field whole again, or answer with a fixed sentence without any stored text ("Stays as it was"). Red test: the scenario above through a real save, and once more with the words of a price list.

## The ruling is not met on the pages (decide with the cure)
"A person who may not read the field reads that sentence without the amount": on a page they read nothing of it. The query gateway takes a hidden field out of the query before it is read, and `toDto` returns only what the query names, so `recordWithoutFields` finds no words there. Only the answer of a save has them. The unit test hands the words in by itself, and no test asks a page.
- No wrong value and no leak, so it does not block alone. Either write it under Limits, or carry it beside the values (for example a list of fields that stay, with a fixed sentence on the page).
- **Do not put the words into `values` of a read.** "Changes" takes every field in `values` that is not named as withheld as readable (`readableOf`, `record-changes-read.ts`), and the change documents hold the raw words of every earlier save, amounts included.

## Checked and right
- **The order of the rules.** Each of the refusals now counts as filled in first, on the older way and with several places. Price first or note first: the link changes, the note follows, 85.00 stays, loses "of Site" and is named in one sentence; with a third site 90.00 follows. The test runs both orders with exact figures.
- An amount that a person typed is still theirs; one that stayed follows the next link; a new record without the value is refused as before.
- **Owed tests.** Both orders; an import with blank cells and with a typed one; a suggested person outside the list, and one whose name is withheld.

## Build in
1. `startFromPlaces`: a value that does not fit is refused also at an edit of something else, when an optional amount with several places is empty on a saved record. The older way lets that edit pass (`old[fieldId] == null`); do the same here.
2. `staysUntold` knows its fields by the ending `_comes_from` alone; an owner's own hidden text "Comes from" would match. If it stays, ask the rule for its field. The same holds for a record given to somebody else in that save, where nothing should be shown (`#readBackOfOwn`).

## Filed (no round)
- The record says thirteen controls; the file holds fifteen.

## For the join into batch 277
**PRICE-LIST-ANY-1 (the same save; conflicts in the interpreter and in the schema)**
1. **Its refusal must come before "stays".** It calls a changed quantity "moved" too, and it refuses two equal prices. This packet's new branch `old && (moved || otherwiseMoved)` stands in the same `catch`. Merged in the wrong order, a changed quantity is saved with the price of before, in silence. Branches for `prices` first; the same for the branch of a required amount. Test: 12 pieces to 8 with two equal prices is refused.
2. **One `fillingWhatMayChange`.** This packet searches value by value (`filled`, `stay`, `unsaid`); that one has three tries (`says`, `refused`). Every `fill.made = true` there becomes `filledIn(fill, fieldId)`, `refused` ends all tries at once, and the try with `says` stays after the search. For another customer decide in words: two equal prices refuse the change (its accepted rule), although here a changed link never stops at one value.
3. **A customer, supplier or item that is itself filled in.** `moved` must ask `relinks`, not only `relinked`; the lines are priced again only for the link a person changed (`linesPricedBy`), not for one that followed. And `/^resolvedValues\[\]\./` counts as harmless, so a link that decides whose price it is passes as only a name. Simplest: add `resolvedValues[].prices` to the uses that decide, with a test; else price the lines again for each link in `startedLinks`.
4. **Order.** Quantity, unit, day and currency of a price may start from a record as well. They must stand before the price in `line-totals.ts`; today only links and currencies come first.
5. `refillAfterLinkSet` was split there (`refillRecord`). This packet's `reads`, `rulesRead`, `startedLinks` and the words while a rule is off must go into the split part.
6. Both packets call their new declaration `v6`, with different shapes: one shape or two versions, and a reader number that refuses either on an older server.
7. Speed: each try prices all lines again (it measured 1.2 s for 100 lines). Measure one changed customer with several started values and one refusal.

**PAPER-NAMES-1 (reads the filled links)**
1. By reading it fits: it reads the stored link after the save, by the maker's own rights, and `documentTemplateRevisions` counts as only a name. No conflict in the code, only in lists and pins.
2. An issued bill takes its links from the change documents. This packet writes a followed link there with its value of before; keep that when `refillAfterLinkSet` is merged. One test over both: a paper prints "Salesperson · Name" of a filled link, before and after the customer is changed.

**Both:** reader 246, shards 618 to 620, `company-rule-pins.json`, `part-pairs.json`, `reachability-producers.ts` and the controls of LOOKUP-KEEP-1 are to be made again, not merged by hand.

---

# Earlier: the reread of d25dc13f3

Verdict: REVISE
d25dc13f380ac667e96736b8270d0ba95ba36ef1

Reread of the difference from 923827890. By reading alone; nothing was run. Both blocking points of the code review are cured. One way is left in which an error is swallowed; it is the same defect as blocking point 2 and a small cure. `I` is `packages/postgres-provider/src/module-runtime-interpreter.ts`.

## Blocking

**A required amount that the new record does not have still holds back everything, in silence.** `I:7489`, `I:7500-7508`, `I:7664-7667`.
- `fillingWhatMayChange` finds what cannot follow among the fields in `fill.filled`. A required amount without a new value (or whose mark-up table gives no answer) throws before it is put there. So the search tries every field but the guilty one, each try fails on it, and the last way out is `without()`: the link is changed, nothing follows and nothing is said.
- Scenario: a contract has the access note and the required day price (85.00) from its site, the note's rule first. The site is changed to one with another note and no day price. The save succeeds. The note is still the old one and says "Access note of Site"; the 85.00 says "Day price of Site"; every other amount from the site stays old too.
- With the price's rule first, nothing was filled yet, so the whole change is refused with "Type the value yourself", which a change of a link cannot do. Which of the two happens depends on the order of the rules.
- The ruling: the link is changed, every other field follows, and what could not follow is named. The packet does so for a required link (`I:7664`), not for an amount.
- Reach: as before, Customize writes the change of a link only for the lines of a cost plan. LINK-SET-LATER-S3 opens it for all.
- Cure: where the value follows a changed link (not where a person emptied it, and not on a new record), call `filledIn(fill, fieldId)` before each of these three throws. The search then finds it, it stays and says so. Red test: the scenario above, in both orders.

## Checked and right
- **Point 1, the line fill.** Dates with a time and addresses are expanded before the insert; raised lines go the same way. Test and control are there.
- **Point 2, the address.** The whole address is written; a site without one empties every column of the old one, and the test reads the row itself.
- **One that cannot follow.** Refused by a check of the record, it alone stays and says so; the link and the others follow; later it follows again. If the change of the link itself is refused, that is the answer. What was read under a lock given back is read again.
- **Rights, at every door.** Form, button, line fill, raised lines, import, assistant and a changed link all read places through the same check of the writer's right. A suggested person is named through that person's own read, and not suggested where the name is withheld. The new words name the place, never a value or a record. The words of an amount stay hidden with its source. A role kept to its own records and such a rule refuse each other. I found no door that tells the value.
- **Build-ins.** The emptied text after an approved change, the required link, the ways out for a field, the approver's sentence, the suggested person outside the list, the malformed ID, and what decides asked first: all done as ruled.
- **Release check.** Its trial records now fill a required link that may start by itself; right, for nothing else would.

## Tests owed
1. The red test of the blocking point, in both orders of the rules.
2. An import with blank cells: named in the ruling, not found in the difference.
3. A plain form that suggests a person outside its listed choices, and one whose name this person may not see: the code is there, no test reaches it.

## Filed (no round)
- The record is behind the code: the limit about the plain form, ten controls (now thirteen), shard 620, the counts of the gates.
- Changing one link tries the save once more for each field that was filled, when one of them is refused. Fine for a handful; look again if a record has dozens.
- Where the record takes no write at all, a value stays with its old words: known, and as for amounts.
