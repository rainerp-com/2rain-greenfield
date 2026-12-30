# LOGIC-MUST-1 — a company's own calculation cannot empty a field that must be filled

Status: CODE FINAL
CI tier: pull request
Branch `packet/LOGIC-MUST-1` from main f8fca1f72. No migration, right or page.

**The fault, in one example.** A tag has the field "Colour", which must be filled. A company's own calculation "Tag colour" sets it on every save and answers with an empty text for a tag named "plain". Until now that save succeeded and nothing stood in Colour, though a person who leaves it empty is refused. Now the save is refused and nothing is stored: *The calculation “Tag colour” gave Look a value that is empty, but “Colour” must be filled.* ("Look" is what the calculation calls its answer.)

**RULE ZERO.** Which blocks make this? The company's own calculation, as it is. Nothing new is built; the tests run on types the code never names.

## The rule, in one place
- `applyLogicBlockUses` (`logic-block-binding.ts`): a text that is empty or only blanks, for a field with presence `required`, is refused with the neighbours' code `MODULE_LOGIC_VALUE_INVALID`. Blanks count because a person's create counts them (`validateMutationInput`). Other kinds cannot be empty here: a number, day, yes/no or choice is refused by its type already.
- Every write goes through that one place (`applyLogicBlocksToWrite` in `prepareMutationOnClient`). Seen on PostgreSQL: a new record, a change, an action with a value to enter, a line, a row of a file. Not tested apart, same call: a line worked out again after its header, filled and template lines, a record made by a button.
- A field that need not be filled may still be emptied.
- **Old records** are not touched. One that stands empty opens, and takes a change of another field as a person's save does: a value the field holds already is no change. Whoever writes that field meets the refusal.
- "Set when empty": a person who leaves a required field out is refused before the calculation runs, so this case is proved at the seam (unit test), not by a person's save.

## What a person reads
The import page showed the sentence at once. The record's form said only "The application is not set up for this step yet", for every refusal with this code. `refusal-words.ts` now lets this one code say its own sentence. It holds labels and limits of the design, never a value of a record.

## Tests
- `test/postgres/logic-block-must-fill.test.ts` (new; seen red first on a new record, a change, the file and the form): 7 parts, green.
- `test/unit/logic-block-use.test.ts`: always, when empty, optional, changed record, old record, three kinds of nothing.
- Control `logic-must-fill`: takes the rule away; run red and restored.

## Gates
All ten older `logic-block*` PostgreSQL files and the unit files green; both type checks; eslint, prettier; `check-expected-red.sh`; `regen-shared --check`. Architecture: 542 of 548 green. 6 cannot pass in this sandbox: 4 need a real Docker (three `matrix pre-lock guard`/`matrix refuses to start` tests, `matrix lock and legacy-process waits`), 2 a user who is not root (`the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`). Node here was 22.24.0, not the pinned 22.22.2.
`ci.yml` changed by the generator only: the same shards in another order, because one test file was added.

## Filed: other fillers that can empty such a field (not the same line, not cured)
Each tried on PostgreSQL with a made-up type:
1. **A formula** that answers with an empty text on a field that must be filled: the save succeeds and the field holds nothing (`deriveStoredDecimals`).
2. **A start from a linked record** whose field holds only blanks: the blanks are stored. A truly empty one is refused in words already (`resolveStartingValues`).
3. **A change sent past the form** with blank text: read in the code, not tried. The check for blanks runs on a new record only; the form itself refuses.
4. The form's refusal page of this code does not keep what the person typed, as before.

## Test it yourself
In Customize make a type "Tag" with "Colour" that must be filled, and a calculation that sets Colour from Name and gives an empty text for "plain". Save a tag named "plain": it is refused with the sentence above. Name it "one": it is saved.
