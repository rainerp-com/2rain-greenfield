Verdict: REVISE
31d7ab28834b15ab1ed8dc66a842bce9f133e06a

Read: `5402467863..31d7ab2883` with its record, by git only. Nothing was run. One fault, with one small cure. The rest of the design holds.

## The fault: a try that is taken back gives its locks back, and the act does not know it
`taken-limits.ts` remembers per act what it holds (`held`, `last`), what it read before (`asked`) and which rules it asks at the end (`later`). An act can go back to a savepoint and go on. PostgreSQL then releases every row lock taken since that savepoint. The act keeps its notes, so `hold` skips the lock ("held already"), and nothing holds the record any more.

**A. Two at once pass the limit (blocks).** `fillingWhatMayChange` (module-runtime-interpreter.ts, `SAVEPOINT starting_values`) tries a link change with the values that start from the linked record. If a rule refuses such a value, it goes back and makes the change without it. It calls `startReads.records.clear()` for just this reason ("what was read under a lock that the way back gave up"). The new notes are not cleared.
Example: frame F has 500, and 480 is pulled. Pulls P and Q are 20 each, without a frame. The field "Width" of a pull starts from its frame, and a rule says "Width at most 100". F is 120 wide. Ann links P to F while Ben links Q to F.
1. Each first try locks F, has its Width refused and goes back. The lock on F is gone.
2. Each second try skips the lock, writes its link and adds up. It sees 480 and its own 20, so 500 of 500.
3. If neither sees the other's save yet, both are saved: 520 of 500.

No older lock helps: a link that is set later has no `totalledRelations`, and the check of the linked record takes SHARE only, which both may hold at once. The packet's own control shows it: without `hold`, "a link set later waits its turn" lets both through.
The figures "before" are also of the first try. If a frame was 10 over, and others gave back 10 in between, a link of 5 passes as "no worse than before".

**B. A rule of a move that was not made stops the press (same cause).** A step that may be passed over (`SAVEPOINT linked_move_optional`, linked-step-runner.ts) runs the move's rule about a total and puts it in `later`. If the move is then refused by one of its conditions, the step is taken back and the list goes on. The rule stays in `later`.
Example: "Start next round" first tries to finish the old round (rule: "held draws: none"), but may go on without. A paper is missing, so the old round stays open. The next step holds a draw of that round. At the end the whole press is refused with "A draw of this round is held", though nobody finished that round.

**Cure for both.** Keep the act's notes together with the savepoint: copy `held`, `last`, `asked` and `later` before it, and put that copy back wherever an act rolls back and goes on. Those are the two places above; one helper in `taken-limits.ts` for both is enough. The next try then locks and reads again.
**Tests that must be red without it:** the ten rounds of "a link set later waits its turn", on a type with a starting value that a rule refuses; and the list of B. Make A a control as well. Only these, the press file and the starting-value files need to run again.

## What was looked for and holds
1. **Passing a limit.** The five writers ask before and after their one statement: new, changed, moved, archived, brought back, linked, also lines worked out again from their record. The limit side is asked when its number or its dates change. The first figures of an act stay the first. Rows of a file are each their own act. Merging moves no link except through these writers.
   Every other statement that writes a record's table was looked up, also the SQL functions (postings, custody, cards, the customer's answer, the credit limit). Each writes a type, a stage or a number that Customize and the compiler refuse.
2. **Stopping work.** Without a limit, `holdTakenFrom` and `keepWithinTaken` return before any query. A record that is over may come down or be changed elsewhere. The own row comes first, then the rest in one order; out of order it does not wait. The 4 seconds bind only the new lock. `MODULE_TAKEN_BUSY` counts as "not known" for automations, so they try again.
3. **Design points 1 to 14 are built.** 1 empty amounts, 2 dates, 3 and 4 refusals in the compiler, 5 the three late locks (but see A), 6 one order, 7 the page's own decision, 8 end of the act (but see A and B), 9 asked again after the steps, 10 one place for writes made by writes, 11 stages, 12 the wait, 13 unseen by the ordinary check and by the release check, 14 the demo server says "no narrowing" where it is started, not where tests open it.
4. **Telling.** Figures and name only for a person whose own page shows both totals and the limit, never on a server that narrows, never to somebody who sees only their own records, never where all companies share the record and each has its own records that take. Others read the company's sentence alone. Totals count within the record's company; a shared record counts all, as it must.
5. **Standing rules.** A move rule about a total was always refused as unreadable before, so none that worked answers otherwise. A rule for a new record is now also asked at the end; that is stricter only where the state left breaks it.
6. **Cost.** By reading, a list of fifty rows on one record adds up twice, not a hundred times; each new record still counts the live ones once.
7. **General.** No type, page or field is named. Form and assistant share one schema. No grant, no migration.

## Small things (none blocks)
- A step that may be passed over and that takes too much refuses the whole press at the end, though the company said "go on". Ask the limit before that savepoint is released and pass it as "rule", or say so on the card.
- "At least 1 ready pair" before an action whose own steps use up the ready pairs can never pass, since it is asked again after them. The card should say this in a sentence of its own.
- At the end the rule sees the new totals but the record's own fields as they were before the press (`prior`). The record says "always of the state the act leaves". Read the row again, or correct that sentence.
- The count test sees TypeScript only. Count the functions in `db/schema.snapshot.json` that write `north_star_module` as well; a new one would pass unseen.
- `holdTakenFrom` leaves out links that are totalled without a limit; `lockTotalledParents` takes those later. Two types that limit different links can then cross. PostgreSQL ends one and it is done again, so nothing is lost. Taking all totalled links together removes it.
- A row of a file that meets "somebody else is changing" out of order is listed as a wrong row. It should be tried again.
- A company that itself wrote 1,000 as the most cannot be told from the default and gets 100,000. That number also stays when the limit is taken off; the sentence for taking it off should say so.
- `takenLimitOffers` binds every total with every field of its type, and walks the whole design for those that fit. Not measured; time it once on the largest design.
- Time one list of fifty rows on a record with 100,000 counted ones; only single presses were measured.
