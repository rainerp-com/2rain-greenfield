Verdict: REVISE
7bffff5e955be389a81a657e83db6d98082c7b0c

LINES-FOLLOW-1, the one full code review, from base 0b441ccf4. Read with git show, diff and grep; nothing was run. The finding below comes from reading the code, not from a failing run. One blocking point; the rest stands.

## Blocking

### P1. With the tick on, one kind of design refuses nothing and settles nothing (stock, silent)
Where: `packages/postgres-provider/src/line-stock-hold.ts` 2421, `followsItsLine`:
`host.orderedOn !== undefined || (host.hold?.holdingStates?.length ?? 0) > 0`. It does not know `linesFollow.held`.
- The refusal of today is skipped as soon as `linesFollow.held` is true (1366).
- What should replace it all asks `followsItsLine`, itself or through `holdsArrivalsFor`: `settleHeldLines` (interpreter 13685, returns at once), `settleArrivedHolds` (2454), the stock keys taken before the rows (971 and interpreter 5303) and the lines a button copies (interpreter 2294).
- `linesFollowProblem` asks only that a hold exists, so Customize and compile accept the design.

Which designs: "Hold follows the line" ticked; nothing ordered for a line (no "ordered on"); Take works in every step (no `takeIn`); no stage where the record holds on EVERY way in, so `holdingStates` is empty. Example: a repair shop's job goes Planned to Open by "Start" (leaves stock) or by "Reserve and start" (holds). Or "Let the parts go" (Open to Planned, releases) and "Back to work" (Planned to Open, leaves).

Example: 6 seals on the shelf, line of 6, "Reserve and start". Held 6, free 0.

| What the person does | Now | Must be |
|---|---|---|
| line 6 to 4 | held 6, free 0 | held 4, free 2 |
| line removed | held 6 for a removed line | held 0, free 6 |
| shelf 8, line 6 to 8 | held 6, free 2 | held 8, free 0 |
| item changed from seal to gasket | 6 seals held, no gasket | 0 seals, 6 gaskets if free |
| 5 out, line to 3 with "Put 2 back" | the 2 stay held for the line, free 0 | held 0, free 2 |

Nobody is told; the next job is refused parts that lie free. Before this piece the save was refused in words, so it is worse than today for such a company. The stock keys are not taken first either.

Smallest cure: `followsItsLine` is also true when `host.linesFollow?.held === true`. Nothing else changes: whether THIS record holds is still asked by `holdsByMove`. The same condition belongs in `savedRecordIdentities` (about 1143): it asks only `holdingStates`, so an edit of the record that recalculates its lines takes the stock key after the row (a possible deadlock and retry, no wrong figure).
The existing "second way" test keeps Open as an always-holding stage, so it cannot catch this.

## Tests owed with the cure (figures by hand)
1. The two-way design above, no `takeIn`, no "ordered on": every row of the table, read from the stored holds and the free figure; held + taken + free is the same before and after each row.
2. The same design, job started by "Start" (never held): 6 to 8 holds nothing.
3. One control: take the new condition out of `followsItsLine`; test 1 goes red on held 6 where 4 is asked.

## My design rulings, read in the code: kept
- B1 one wider question whether a record holds: kept, except P1. The memory of a removed last line (`FOLLOWED`) is settled by the next holding or releasing move.
- B2 put back: needs returns by line and the held tick; "Send again: yes" for that slip; closed day, closed books, waiting slip and stage refuse, and nothing is written.
- B3 billed line: any bill, claims less credits, asked in every line write and again under the locks; names the invoice and says credit it first.
- B4 locks: stock keys, fence, rows deepest first, one entry plan for both returns, item rows. No circle found.
- B5 item chosen later: own line, no waiting slip, not billed, no parts out, editable stage, revision, the edit's own right; the new item's key is taken first; only from the page.
- B6 described line: no stock, no cost, no bill; the bill button, the page and "Ready to bill" name it.
- B7 own request: one declaration; compile derives every action but create; judged inside the write in the record's company; a role shut out of the action does not lift it; an agent counts as its person; unknown maker is not theirs; import and assistant are refused.
- Help from another line: only what is spare beyond need, never another record, shown before and compared again at the confirm.
- Ticks off give the design's old bytes back; an older runtime refuses the design; a company without the ticks sees no change. No crossing of companies found. No new role, permission, account or tax rule.

## Filed (not blocking)
- A partly billed line may put back the slip that was billed while an unbilled one remains; quantities stay right.
- A described line keeps its place in the waiting row from the day it was made, not from the day its item was chosen.
- Labour lines without an item stop going on bills once "item later" is ticked, until an item is chosen; the approver sentence says so.
- A new quantity and a chosen item are two writes; an edit of the record that lowers a line keeps today's refusal.
- No test of a list step that moves a line for a role with only its own lines.

## For the join (277, 278, the rest of 279)
1. Migration 0348 is taken: next free number after 0353 to 0355 of the tip. Its `staff_member_closed_part` is 0347's text: merged as it is, it silently drops the rows of 0350, 0352 and others. Start from the LAST text on the tip and add only `('extendLifecycle','$.**.linesFollow')` and `('extendLifecycle','$.**.itemLater')`; test both and one older row.
2. Operation reader 256 is BILL_PRICE in 277, and 261 is taken in 278: `LINES_FOLLOW_OPERATION_READER` becomes the next above the tip.
3. 277 LINK-START-1, PRICE-LIST-ANY-1 (money): a price nobody typed is now asked again when a link changes. Choosing the item must do exactly what an edit of the line does: a typed price stays, an untyped one is asked for the chosen item. Test both.
4. 278 LINK-SET-LATER-S3: `linksOf` gives a line no later link. Keep it so: a line's item is set only by "Choose the item", with its own guards.
5. LINES-MOVE-1 (rights): its move must pass `requireOwnLine`, or a role limited to its own lines moves another person's; the maker stays with the line.
6. LINES-MOVE-1 (stock): when the last held line goes to another record, the old one keeps no `FOLLOWED` row, so a line added there later is not held. Leave that row on the old record, never on the new one. Example: line of 6 moved away, new line of 2 on the old job: held 2.
7. STAGE-BILLS-1 (money): lowering a line, putting back and choosing an item must also refuse a line that a stage bill or an agreed total covers; a described line is on no stage bill.
8. LOST-SAYS-1: undo of a list step passes the same line guards; it must not bring back a hold that followed its line.
9. Pins, staff kinds, part pairs and the schema picture are made again; shards 675 to 682 collide.
