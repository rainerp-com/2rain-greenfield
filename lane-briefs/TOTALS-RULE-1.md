YOUR ID: TOTALS-RULE-1
A RULE THAT READS A TOTAL, AND A LIMIT ON WHAT OTHER RECORDS MAY TAKE FROM A RECORD. DESIGN FIRST. Migration 0476 if any.
Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole. BASE: packet/<YOUR ID> from origin/packet/BATCH-286, then merge origin/packet/PROVE-1 (tests only): its record docs/execution/packets/PROVE-1.md says what is missing, and its tests ASSERT the gap. When you cure a gap, turn that test round so that it proves the thing; never delete one.

FOUND by the proof (items 2 and 4, faults 1 and 4):
1. A rule on a MOVE cannot read the totals of the record's lines (`module-runtime-interpreter.ts`: the `guards` call of `requireFormulaValidation` hands in no total reader). So "a wrong combination of options" cannot stop Accept.
2. A rule "Quantity is at least Called off" (a total) is accepted in Customize, and then NO new line can be saved at all (`MODULE_VALIDATION_OPERAND_UNREADABLE`). A person's work stops: cure it first, and show it red first.
3. Nothing stops other records from taking more than a record has: a frame order for 500, orders against it for 520.
4. On the local demo server every rule that reads a total refuses.
BUILD: rules read totals wherever a rule is asked (create, change, move, a line that is added, a record made by a step, an import, the assistant), always of the state the act would leave. And one rule form in the existing rules block: "the total of [these linked records] may not be more than [a field or a figure of this record]", asked when each of THEM is saved, moved, changed or brought back from the archive, under a lock on the record that is taken from, so that two people at the same moment cannot both take the last 20. The refusal says in the company's words what is left. Lowering the record below what is taken is refused too. Who may not read the record or the total learns only that the rule stops them. More than one level and links on lines: say in the design what holds. Never a deadlock: one order of locks, said and tested.
DONE WHEN, on made-up types: a frame of 500 with 480 taken lets 20 and not 21, also with two presses at once; a wrong combination over option lines stops Accept in words; the total of an empty list is nothing and not an error; a second company has none of it.
This is critical (every write): one independent read of the design by a note, one of the code. Push DESIGN READY, later CODE FINAL TOTALS-RULE-1.


## THE DESIGN IS READ, 29 December: ACCEPT at 9f78ca8ab (claude/review-TOTALS-RULE-1-design). Build it, with this
1. Points 1 to 7 of the read are CONDITIONS, each with its test; 8 to 14 are part of the work. Your two questions: yes to both (whoever makes it better may, also while it is over; an empty amount takes nothing until it is filled in).
2. RULING on point 15, no wall in ordinary use:
   (a) a total that a limit reads counts as many records as the platform allows today (100,000) unless the company stated less itself; measure one press at 1,000, 10,000 and 100,000 counted records and write it down. If the largest is too slow for a press (more than about 300 ms), say so with the number and choose the largest that is not; the card in Customize says the number, and the sentence at the wall says what to do.
   (b) LAST SLICE of this packet: a type that a button of the platform makes from a record ("Make a call-off" on the frame itself) is the ordinary use of a frame. Let it be totalled where that maker can ask the limit in its own transaction like the other writers. If one of them cannot, push a commit "QUESTION FOR THE ORCHESTRATOR" with the reason and the price and go on. Until then the refusal in Customize says it in words.
3. The controls of the read, six; no more.


## THE CODE IS READ at 31d7ab2883, 29 December: REVISE, one cause (claude/review-TOTALS-RULE-1-code; read it whole)
1. **The cure (A and B):** what an act notes (`held`, `last`, `asked`, `later`) goes back with the savepoint: one helper in `taken-limits.ts`, used at `starting_values` and `linked_move_optional`; and a test that finds every place where an act rolls back to a savepoint and goes on, so that a third one is red until it uses the helper. The two tests of the read red without it; A also a control.
2. The small ones, all short, in this order:
   (a) a step that may be passed over asks the limit before its savepoint is released, and is passed over like for any other rule;
   (b) at the end a rule reads the record's own fields again, so "the state the act leaves" is true;
   (c) the count test also counts the SQL functions in `db/schema.snapshot.json` that write a record's table, each with its reason;
   (d) all totalled links are locked together in the one order;
   (e) a row of a file that meets "somebody else is changing" is tried again before it counts as wrong;
   (f) sentences: on the card, that a rule "at least" is asked after the action's own steps too; on taking a limit off, that the number of counted records stays;
   (g) times: the offers in Customize on the largest design of the repository, and one list of fifty rows on a record with 100,000 counted ones. Over one second is a finding: cure it or push QUESTION FOR THE ORCHESTRATOR.
3. Merge origin/packet/BATCH-286 at 95b47e2644 (cured, in its full run) and run again: the files of this packet, those with starting values, the press files, types, lint, regen --check, check-expected-red. No more.
Push CODE FINAL AGAIN TOTALS-RULE-1; the same reader reads the difference alone.
