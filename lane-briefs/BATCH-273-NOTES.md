# BATCH-273, notes for its joining lane (BINDING, grows)
Pieces: TAKEN-LINE-1 (ACCEPT 9f317ac4a), MONEY-ASKS-1 (ACCEPT b811eac8e), PAPERS-LINKED-1 (third round). Base: 271 and 272 joined in one tree; the orchestrator names the commit.
## TAKEN-LINE-1 (part Round 2 on origin/claude/review-TAKEN-LINE-1)
- Order: settleArrivedHolds, holdSavedLine, passOn. Joined tests with WAITING-STOCK-1: 5 to 3 passes 2 on, once; one change that lowers line 1 and raises line 2 of the same item; two jobs passing to each other at once; a declined job that waits.
- REPAIR AT THE JOIN, an older fault: goods that arrive, or are put back, while a declined approval waits are held at once for one line, and the approved Start then holds nothing for the others. While the approval waits nothing is held; the approved Start holds every line as far as it is free. Red test, one control.
- DROP-SHIP-1: `direct` in line-stock-out.ts, holdSavedLine and held-in-part.ts; settleHeldLine stays on create. A direct line holds 0; the words at Close and of the refusal; a delivered line is never offered for removal.
- MADE-PLAN-1, SHOP-STOCK-1: 5 needed with 2 held counts as 5 needed once; the pick list says 2 here, 3 short.
- Limit for the record: a line added in an unmarked stage while others are held locks its stock late; a deadlock is possible, retried once, no wrong quantity.
- Conflicts seen against 271: line-stock-hold.ts, module-runtime-interpreter.ts, ordered-for-read.ts, semantic-operation-gateway.ts, component-registry.ts, surface-runtime.ts, ci.yml, package.json, posting-kernel-guarantees.md, reachability-producers.ts. Both warnings (BILLED-STANDS-1's too) stay.
## MONEY-ASKS-1 (part Round 4 on origin/claude/review-MONEY-ASKS-1)
- NEEDS CODE at the join: "Bill it again" frees an earlier share without asking BILLED-STANDS-1's laterSharesStand (0304_void_asks.sql:190-230): it must ask it, as Void does. Red test first: 40 % of 1,000.00 waived, 600.00 issued after it, then "Bill it again" is refused and says why. One control.
- Joined tests with 271: the shares check in Void for both answers; cancelling a job whose 182.00 was waived; one bill of several sections with one waived (SECTIONS-ONE-BILL-1). With 272: a taxed rent bill voided "not billed again" (its tax taken back once); a deposit where tax rules stand says "not compared"; income spread over months after such a void.
- Its migration gets the last number. 271 and 272 do not restate its two SQL functions: keep its texts.
- Limits: a waived one-time fee stays "as billed" (can read 15.00 too much while a taken-back return is open); a record that cannot be told stays blocked until "Bill it again".
