Verdict: ACCEPT
5379fa3569a0bdb95c7384d4e3c02dedb0093985

Read with git only: the whole difference from 3e4796b1f8 (B2, accepted) and the text around it. Nothing was run. RULE ZERO is kept: the boxes come from the stored price rules of a type; no type, page or trade is named, and a company makes the same in Customize.

## Musts

None.

## Shoulds

1. **Two boxes on one line can carry the same name, and then the wrong amount is told.**
   `packages/canonical-model/src/time-price-question.ts`, the label of `things`: something booked is called by its type, not by its place on the record.
   - How it goes wrong: a record books two things of one type in two places ("Front" and "Rear", both of type "Unit"), with a price rule for each. The line then asks "Unit" and "Unit". Whoever fills them in the other way round gets each rule's price for the other thing. The database cannot notice: both are of the right type and company. The answer repeats "Unit: ..., Unit: ...", so it does not show there either. Two links to one type that no page names do the same.
   - The bill is not touched, and the part is closed. But TWO-PRICED-RULES-1 is accepted, so such a record can soon be billed, and this question will be asked of it.
   - Cure: call the box as the price rule's own form does, by the place it is booked in (`slot.label` in `billing-binding-draft.ts`, `pricedByOffers`); if two are still alike, add the type or the rule's name. One test with two places of one type and different prices, compared with the bill. Today two boxes are proven by the unit test alone. Do this before `asks` is opened.

2. **The sentence about groups is not true of every rule.**
   Same file: "What is chosen is priced by the group it is in" stands there as soon as there is a box. A rule may go by the item alone, where there is no group; and of a rule by group alone, what is chosen is the group itself.
   - Cure: say it only where a rule has an item and a group.

## What holds

**1. The database function, line by line beside 0336 and 0290.**
- The checks of the reader are the same text: the rule must stand in the pinned release, both of its queries must be granted in this company, and so must the reading of the company. They come before anything is said of a thing.
- The prices are chosen by the same conditions. Left out are the prices agreed on a record and those a record was billed at; without a record there are none. The limits and their order are the same.
- Each thing must be of the rule's own type and in this company, by the check a price is published under. One that is not, and the whole call is refused. That check never answers "unknown", so it cannot be passed by an empty answer.
- The group is found and never taken from the caller. A linked thing: the group it had at the start of the time, as in `billing_priced`. A booked one: the group of now, as for a record that was not handed over yet. A group alone: the thing itself.
- It writes nothing, is taken from everybody and given to `north_star_runtime` alone. No table, login, role or right is added: the record's list is complete.

**2. A saved record goes the old way.**
- With a record, `thing` is refused. The scope, the key and the call are byte for byte what they were: `unsaved` is not written into the key when it is absent. Things have a scope of their own, and a mixed list is refused, so a record is never read as a thing.
- `beforeWork` may now be waited for. It is asked in the planned price alone, right before the calculation; bills and Generate do not pass it.
- Something not saved needs a thing exactly when its rule prices by one, else the program refuses. It still cannot become a bill.

**3. The boxes.** Both sides number them from the same rules in the same pinned release, sorted by their own keys, so the order of the rules does not matter. A type without a reader leaves its box out without moving the numbers of the others.

**4. The lines in a row.** Every line waits for the one before it, and the clock is read after the wait. Nothing in the row can fail, so no line can hang there. The first line is always answered. The control turns red for the reason it names.

**5. What a person learns.** The door reads each thing first, as this person and in this company. One that is hidden, of another company, of another type or not there gives the same words, and the engine is not asked. The log gets the kind and the code of an error, never its message. "More than may be asked for here." says nothing of what there is.

**6. The shoulds of B2.** 1, 3 and 4 are cured in code. 2 needed none: the check of a record's number takes small letters alone, for the customer and for the thing, and a test holds it.

**7. Tests and controls.** Made-up types, prices worked out by hand, eight random bills, a group that moved, a group alone, a second company, a person without the right. All 6 new controls, and every older control on a file changed here, find their text exactly once. No older test is weaker: those of B2 that changed expect the new behaviour.

## For the join

- 0421 is taken in batch 296 (`0421_agent_runs.sql`): give the migration the next free number, and with it the `file` of four controls. In batches 296, 301, 302 and 303 no later migration writes the functions it stands on again.
- `billing_quote_terms_of` is not in the lists of functions that tests put on their own clock (`test/helpers/rate-hires.ts`, `CLOCKED` in `test/helpers/proof-world.ts`). The tests here do not need it; one that asks "Try it" on a test clock will.
- The record's limit "cannot issue a bill with a line of each" is out of date once TWO-PRICED-RULES-1 is in.

## For the owner

One new function in the database that only reads. No new access, and nothing opens.
