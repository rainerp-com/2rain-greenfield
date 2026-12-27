Verdict: ACCEPT
93ce2c3617ef9dea49eb92eb86c8e0c49718e73a

LINES-FOLLOW-1: the full code review was made at 7bffff5e9 (base 0b441ccf4), its one blocking point is read again here. Read with git show, diff and grep; nothing was run. Nothing blocks any more.

## P1 (from 7bffff5e9): cured. Only the difference 7bffff5e9..93ce2c361 was read this time
What it was: with "hold follows the line" ticked on a design where no stage holds on every way in, today's refusal was gone and nothing settled the hold (line 6 to 4 kept 6 held).
- `followsItsLine` is now also true when `host.linesFollow?.held === true`. That opens every place that asked it: the settling after a save, the stock keys before the rows, and the lines a button copies.
- `savedRecordIdentities` asks the same condition, then `holdsByMove`, the question every save asks: a header edit that recalculates lines now takes the stock keys first.
- Nothing new is opened. Without the tick both conditions read as before. Keys are taken earlier, in the known order, none later. Every read stays bound to the record's company. Whether THIS record holds is still asked of the record, so a design with the tick does not hold for a job that never held.

Tests by hand, `test/postgres/lines-follow-ways.test.ts`, for a repair and a counter sale; the test first proves the design has no always-holding stage, no `takeIn` and no "ordered on":

| Case | here | held | free |
|---|---|---|---|
| 6 to 4 | 6 | 4 | 2 |
| line removed | 6 | 0 | 6 |
| shelf 8, 6 to 8 | 8 | 8 | 0 |
| seal to gasket | 6 and 6 | 0 and 6 | 6 and 0 |
| 5 of 6 out, to 3, 2 put back | 3 | 0 | 3 |
| opened by "Start", 6 to 8 | 8 | 0 | 8 |
| parts let go, started again, 6 to 8 | 8 | 0 | 8 |

My first review said free 2 in the put-back row; 3 is right: the one never taken is free too.
Control `lf-no-stage-always-holds` takes the condition out of `followsItsLine` and names the red of the lowered, item and put-back cases in both trades. That the tests are green and the control red is the lane's word and CI's; nothing was run here.

## My design rulings, read in the code: kept
- B1 one wider question whether a record holds: kept. The memory of a removed last line (`FOLLOWED`) is settled by the next holding or releasing move.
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
- The new condition in `savedRecordIdentities` has no test or control of its own; without it the risk is a deadlock and retry, no wrong figure.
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
