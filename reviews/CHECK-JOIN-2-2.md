Verdict: REVISE
9b6e55f655352221ae5a4a9e97c286cd3daac1a7

Part 2 since the acceptance of 6c0672292791a70fdc649a175d6cb60c1880abe7. Git only. I ran nothing. The report of a timed-out PostgreSQL proof is no evidence either way.

## Must

The check frees a button that the store still holds. In config-blocks.ts line 1041 a move can be marked as cancelling. At config-walk.ts lines 1420 and 1635–1643 that one mark erases both who made the record and the fact that the button has been used. Try a button that makes one record, then New → Planned → New by a cancelling move. The record is still live. Another press is refused. The check can offer that press and also lose the way to undo the first one. See 0308_raised_over.sql lines 33–44, bill-stages.ts lines 35–49 and the existing example in bill-stages.test.ts line 389. A stage reached by a cancelling move and an ordinary move has the same risk. A blocked end may free the button without any cancelling move.

Use the shared rule for a stage that counts as called off. Keep track of who made a record separately from whether it currently occupies a place. Try returning to the first stage, both ways into one stage, a blocked end, a real cancellation and bringing back what was cancelled before pressing again. Where it cannot be followed, say so. No migration or change of date is needed.

## Should

- Where the button makes one for each line, marking the whole source for an undo also limits it to one press. See config-walk.ts lines 436–440, 679–680 and 1452–1459. In the made-up lease in config-flow.ts, add part A, write its paper, add part B, press again. The store takes B alone (docgen-capability-executor.ts lines 958–959). The proof adds both parts before the first press. Keep the mark by line, or say when a second press is not followed.
- A rule that might fetch the sledge is not a sure way back. In config-blocks-booking.ts lines 1378 and 1431–1438 an alternative marked `asked` can cause the report to require that return. In record-finish.ts lines 255–260 and 341–347 a step that a rule may ask for cannot prove an alternative. Try the tour with Return's Fetch proposed by a rule alone. Use a definite return for that test of an alternative. Keep the separate treatment of the finishing action's own steps.
- The restriction on a changed role remains a separate permissions issue. Config-check.ts lines 866 and 889 compare the company's role without its version. Current-policy.ts lines 649 and 981 still compare the stored keys. Moving holders to a new version (0217) can make the check say an action is withheld when the stored exclusion names only the old version. Before showing this check to a company, prove that case with a real change of role. The existing unit test uses the same version for both.

## For the owner

The check now follows steps of bookings, workflows and orders that move goods. It reads general declarations and uses invented types. The three earlier remarks about the stock refusal, a list containing itself and planned stops have changes in the code. The check has no live page or authority over a posting. This part adds no function in the database, migration, table, login or right. Pending evidence includes the workflow proof that ran out of time and the full run of the orders proof.
