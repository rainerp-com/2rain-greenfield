# LOGIC-MUST-1: a company's own calculation cannot empty a field that must be filled

A fault on main, small, and it goes before new work. Read first, all binding: AGENTS.md; from origin/claude/lane-briefs, folder lane-briefs: RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, and from FIELD-MEANING-1.md the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE.
Branch: packet/LOGIC-MUST-1, made from origin/main f8fca1f721.

**What is wrong.** `packages/postgres-provider/src/logic-block-binding.ts`: `logicBlockStoredValue` takes any text that is not too long, the empty one too, and `applyLogicBlockUses` writes it without asking whether the field must be filled. Example: a tag has the field "Colour" that must be filled; a calculation sets it "always" and answers with an empty text. The save succeeds and nothing stands in the field. A person who sends the same is refused (MODULE_REQUIRED_FIELD_MISSING). Proof by somebody else, to copy from: `git show origin/claude/config-1:test/postgres/config-true-faults.proof.ts`, its second test, type "Tag".

**What to do.**
1. See it red first, by a test on PostgreSQL with a type the test makes up, in the way a person saves.
2. Refuse the save where a calculation answers with nothing for a field that must be filled, with a sentence that names the calculation and the field, in the same words and with the same code as its neighbours there. What counts as empty is what counts as empty when a person saves (look at the check in `module-runtime-interpreter.ts`; blanks alone, if they count there). A field that need not be filled may still be emptied.
3. Look once at every way such a calculation writes: a new record, a change, a step, lines, a value worked out again later, a record made from a file or by a button. One place for the rule if there is one; else name each place and test it. And look whether any OTHER filler that answers with a text (a formula, a start from a linked record) can empty such a field; cure it if it is the same line of code, else write it into the record and stop there.
4. What stands in records today is not touched; an old record with an empty field can still be opened, and is refused in words at its next save only as a person's save is.
5. Tests: the four cases (set always, set when empty, optional field, changed record), a page a person sees with the sentence, one control that takes the rule away.

No migration, no new right, no new page. Keep the change small. Record: docs/execution/packets/LOGIC-MUST-1.md, at most 60 lines, "CI tier: pull request", first the fault in one plain example for the owner. Before the end: your files and their neighbours (all `logic-block*` tests), both type checks (--noEmit), eslint, prettier, `scripts/check-expected-red.sh`, test/architecture. Push often to your own branch; never force, no pull request, no run on GitHub, no advisor tool; invented names only. End with the commit CODE FINAL LOGIC-MUST-1.
