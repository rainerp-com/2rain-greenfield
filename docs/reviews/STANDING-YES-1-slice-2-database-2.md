# Second read of SLICE 2 of STANDING-YES-1, the database half, at 7b0f0befc8

ACCEPT. Commit read: 7b0f0befc8 (difference from c7946f4967, database half). Reading only; nothing was run.

## MUSTS
None.
- **D1 is cured.** Each guard speaks with its own word, as the login of the pages, with fixed values.
- **D2 is cured.** `words` from the caller are dropped before the row is made. The signature, the going-on and the history read what the database took from the design and the program.

## SHOULDS
1. **No database test shows a robot stopped by "a person reads first".**
   - `standing-yes-reads` asks only the design.
   - `previewMoveWarnings` answers with an empty list for whoever is not eligible, and an empty list lets the act go on.
   - By reading, the robot is asked for the same two rights as for the act, so it is told. One test with a warned move would hold that.
2. **Long names.** The list of choices cuts the label at 160 characters and the program's name stands first. A workflow id may have 160 characters, so the act can fall out of the list; the review still shows it. Cut the name in the label. "late-fees" and "late_fees" are also both called "late fees".
3. **Quotes and turning characters.** An app's name may hold quotes, and marks that turn the direction of a text are not surely refused (0469 refuses only control characters). An app called `Notes” do this by itself: Add a note. “` spoils the title and the going-on line. "mayDo" stays right on a line of its own. Refuse or strip these in `standing_program_called`.
4. **One word of the caller is left: the currency.** Where neither the field nor the record names a currency, `standing_yes_never` accepts any of the three. "USD 200.00 each" can then stand for figures that say no currency. Refuse a currency there.
5. **`words` holds at most 8,000 bytes.** Many fields with what works with each, or a very long reason, pass that. The owner then meets a raw database error, because `refusalOf` does not know it. Cut the text or give it a sentence.
6. **`standing_act_writes` is wider than its comment.** Every field named in any `resolvedValues` row passes `otherField`, also one that is only read there. Our own code cannot use this, since `sent <@ y.fields` stands before it. Take only the field that is filled in.
7. **A new lock pair.** `take` now reads the amount FOR SHARE and the act then updates the same row. Two workers with two proposals on one record can deadlock. One is undone and leased again about a minute later. FOR NO KEY UPDATE avoids it.
8. **Two yeses that cross both say "on" in the owners' list,** while everything under them waits. Say it there.

## Right, by your questions
1. **Guards and controls**
   - The older triggers that fire first let these rows through; those of 0255 look only at `item:` work. So the words come from the new guard, and without it each insert fails on something else and the test is red.
   - `notCounted`, `otherFigure` and `otherWords` are provoked behind the count, and each act is undone.
   - Each control's text stands exactly once in its file, and the tests it names exist. The two new ones on the guard and the count go red for their own reason, as far as reading shows.
2. **Signature.** The program's name comes from its id or from `connection_programs`; act, type, fields, amount and what it opens come from the design. What an owner fixed as a reason is still the caller's text, and rightly: it is what gets written.
3. **The small ones**
   - **Decline:** a robot gets "refused", also for an app's proposal, which goes through the same function.
   - **Crossing:** no lock catches two signings at one moment; the question at every `take` does, with a fresh look. An act already under way when the second yes goes live is harmless, because the second then waits.
   - **Lock order:** the "leave alone" field is read after run and proposal are held, and `askWholeAct` runs before the counter.
   - **Stop:** what was leased at a stop becomes "again" with its tries set to nought. Outside a stop it is bounded at three. The stop is shown to the thousandth of a second.
   - **Pause:** a pause waits for an act under way, through the lock on the connection.
4. **What the cures opened**
   - Every question of the old judge is still there. The new one adds the list of what is harmless, calling off, bookings that may be freed, and records that follow.
   - `jit = off` is bound to the functions and falls back when they return; it touches nobody else.
   - The parts of a signature are the same column, now jsonb; `stood` is a new column in a table without grants and with row security. All new functions are revoked from PUBLIC. Only `standing_yes_offer` is callable, by the pages, and it asks for the owner and the company.
   - No yes can be older than this change: 0490 has not landed. A store that ran the earlier 0490 has to be made anew.
   - The program's digest over its whole row is steady from release to release: the workflow's own account is worked out from its id.
   - An ordinary person's yes, no and warnings behave as before.
5. **A person reads first.** It is asked inside the transaction of the act, after the proposal is held and before the act. Another person's booking can still land in the moment between. A person's own press has the same gap, and a wider one, since its warnings are read before the press.

## Not checked
- No test, control or database was run, so greens, reds and deadlocks are concluded from the text.
- The snapshot was compared only for the changed tables and some of the functions.
- What may be signed (the content of the lists in `standing_act_never` and `standing_fields_of`), the pages and the wording: only where they touch the database half.
