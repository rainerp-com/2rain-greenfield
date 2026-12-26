Verdict: REVISE
e2b38dfd794de1374a61ef6bda77bf2cc9df031a

Design read, by git reads only; no test and no database was run, figures by hand. Read: the design, the brief, the owner's rules, the kernel guarantees, ADR-0094 point 9, and the code it reuses at this SHA. The way is right: one block, existing holds and slips, off until a company ticks it, no new role, permission, ledger role, account or tax rule. Seven points must be in the design before the code that depends on them. All cures are small. `lsh` = `line-stock-hold.ts`, `mri` = `module-runtime-interpreter.ts`, both in `packages/postgres-provider/src`.

## Blocking

**B1. "Does this record hold?" is asked after its hold is gone, and in two ways.** A save asks: a stage in `holdingStates`, or a live hold a move placed (`holdsForSavedLines`, lsh 2519). A put-back asks only the stage (`planLineStockPutBackHold`, lsh 1670). `holdingStates` holds only stages where the record holds on EVERY way in. Until now that did no harm, because such a line was refused; `held` lifts the refusal.
- Job 14 is "Open", which is also reached by "Reopen", where nothing is held. Its only line holds 6 of hose A. The item (or place) becomes hose B, 10 free. The 6 are released, then no placed hold is left, so B is held 0 of 6, and "Held for this record" uses the same question and says nothing. Expected: A free 6, B held 6, free 4.
- In the same stage a put-back is not held for the job: the 2 that come back go to another job that waits, before line 2 of job 14 gets them. That is against tick 3.
- Cure: with `held`, ask once, under the locks, BEFORE the first release or put-back of the press, by the wider question (stage or placed hold, no declined approval pending), and use that answer for the whole press. The plan of stock keys asks the same (`savedLineIdentities`, lsh 1040, looks at `holdingStates` only, so there the key comes after the rows; the sentence "a line write takes its stock before its record already" is not true for these stages).

**B2. `putBack` needs three things the design does not name.**
- Part returns. A design without `partReturns` brings back only the whole slip: 5 out, 3 wanted, and no way to bring back 2. Cure: the tick asks for part returns and for `held` (without `held` one held piece beside the 5 out still refuses the save); refused in Customize in words.
- The answer to "Send them again?". Put back refuses without it (`draftPutBack`). With "No" the 2 are not held for the job again, so an older job gets them before the job's own line 2. Cure: the press answers "Yes" itself; the line written right after ends the need. Afterwards 3 asked, 3 out, 0 closed, 0 owed; raised to 5 again it owes 2.
- Which days count as closed. Goods and books have a day each (`enforcePeriodLock`; the company's closed-through day). Cure: refuse when the day the parts left is closed in either, and also when TODAY is closed in the books: else the ordinary return posts the goods and leaves its journal waiting, so 22.00 is back on the shelf and not in the books.

**B3. "A line that is billed" is not seen where the bill is for what was taken.** Today's guards read invoice lines made from the record's own line, and only for "Bill lines" (`collectedFrom`, `locksOf` in `docgen-invoiced-guard.ts`). "Bill what was taken" claims the SLIP line (0262).
- 5 taken at 12.00, invoice issued for 60.00. The line is lowered to 3 and 2 are put back: no guard speaks, the customer pays 60.00 for 3 (36.00).
- Cure: refuse when an issued, not void invoice line stands on the line OR on any of its slip lines with something out, whatever lock the design declares; read again under the locks; the reason names the invoice only to a person who may open it. A draft may stay as today: it cannot be issued until its button is pressed again.

**B4. The locks of a put-back from two slips can circle, and in a company with stock in the books it is always refused.**
- Waiting records are missing from the list. Each return locks the records that wait at ITS place, then the item row (`inventory-posting-service.ts` 2726-2798). 3 out from Shelf A and 2 from Shelf B: return 1 holds the hose's row, then return 2 (or the line write, which passes on a hold at a third place) wants job 9, which waits at B. A slip of job 9 taking the same hose at Shelf C holds job 9 and wants the hose's row. The database ends one of them.
- Two returns at cost are two journal entries. Without a plan the second is refused (`ledger.oneEntryPerTransaction`), every time. The database already accepts part returns in a plan (0311); DROP-SHIP-1 does it (`openPairedPress`).
- Cure: copy that order: all stock keys (every slip line, every live hold of the record, the new item and place); then in ONE ID order the slips, the record, and every record that waits at any of those places; read all again against the digest; then `planJournalEntries` with the number of returns and their items; then post; then write the line. No record row is waited for after an item row. The line itself: held before the header, as ADR-0094 point 9 says ("line, then header"); say where it stands beside "slip, record, line".

**B5. "Choose the item" goes round the guards of a line edit.** It is a set link. The checks "a slip waits", "held by a move" and "on an invoice" leave set links out (`requireNothingWaiting`, `roleOf`, `requireNotInvoiced`), and today every set link on a line but one is refused (`requireLineMoveAgreed`, mri 15285), which therefore must be opened. The new item is not in the plan of stock keys either (it is in `linkSet`, not in `relations`), so its key is taken after the line and the job, while a receipt for job 14 takes the key first and then the job.
- Eva chooses SEAL-40 on a line that stands on an issued invoice at 40.00, or while a slip of the job waits: nothing refuses it (on an invoice only where the bill took its words from the item link), and the line then says something else than the invoice.
- Cure: ask all three with the line edit's words, as `requireLineMoveAgreed` does for its one link; the item's key in the first sorted call; bound to the revision that was read. Say whether an item already chosen may be changed: yes only with nothing out, by the same path.

**B6. A described part can be billed.** "Bill lines" bills the stored amount of every live line. "Seal, about 40 mm", 1, price typed 40.00: the invoice has 40.00, no part was chosen or taken, the cost is 0.00, and after that the item can no longer be chosen. "Bill what was taken" leaves it out, but says "does not come from stock", which is wrong for a part nobody has chosen yet.
- Cure: a line without its item, in a table where the item may be chosen later, is left out by both buttons and named: "Line 2 'seal, about 40 mm': choose its item first." The record's page counts such lines in the same words beside "Held for this record", so a job is not closed with one unseen.

**B7. "Own" must cover the whole set, at the door every write passes.**
- A restriction is per action, and Change, Remove and Choose the item are three actions with one right. If the owner ticks only Change, Ben removes Eva's line of 4 held hoses, and they go to another job. Cure: `own` is one choice for a line table; compile writes it for change, remove, restore, choose the item and the line's own moves, and refuses a part of the set. It is never added to `excludedRoleKeys`: those take the action away entirely.
- `#invokeAlone` is not the door: list steps, opened records and what follows a press call `#invokeOne` directly (about 15 places). Cure: judge it in the write's own transaction, where the right is decided in the record's company, and in the review too.
- A line made together with its record, or copied, has no change document of its own (`waitingSince` says so). Cure: no maker found means not his. Not the maker of the record instead.
- "Another role lifts it" only in the company of the record: Ben is a technician in North and works in the office in South; in North he stays held to his own lines.

## Checked and right
- 6 held, lowered to 4: 4 + 0 out + 2 free = 6; raised to 7: 6 held, 1 short; removed: 6 free.
- Help inside a record: surplus = held less (asked less out), read at the posting under the stock key and the record's lock. A raise of line 1 at the same moment waits on the same key, and while the slip waits lines cannot be written at all. Never another record's, never numbered stock (nothing is held of it).
- A put-back restores each slip line's own cost, lot and serial; the undo is the ordinary return. A slip already waiting refuses. Assistant, import and automatic steps keep the refusal; the lowering of a hold itself runs through every door, as in TAKEN-LINE-1.
- "My own request" after the office changed it: it stays Ben's (the brief says so), and his old page is refused by the revision. What is out still needs the right to put back. If he loses the right between question and yes, the write refuses, provided B7 is judged there.
- A change that needs a second person's approval refuses the whole press; nothing is half done.
- General: repair and sale use the same path; without a tick the design keeps its bytes.

## Forgotten and silent (no red test today)
- Goods the supplier delivered straight to the customer were never on a shelf: such a line must keep today's sentence, not get "Put 2 back on Shelf A?".
- 2 set aside at "Damaged" are on hand but not free: 0 out of 2 may be counted free or held.
- A line lowered because the RECORD was changed (quantity calculated from it) keeps today's refusal; say so.
- One yes sent twice must bring 2 back once.
- Which of several holds of a line is lowered first goes by random ID today. Choose: what was given from free stock first, a move's hold last.
- LINES-MOVE-1 at the join: who made a moved line, and B1's question on the other record.

## Filed (no round)
- "Another role lifts it" and "adds as before" belong in the form's own words. The slip's review and its posting must name the same line and quantity, else "read again".

## Tests owed, figures by hand (before, after: held + out + free is equal in each)
1. B1's two cases, in a stage that holds on one way in only.
2. Hoses, 6 on hand: 6/0/0, to 4: 4/0/2, to 7: 6/0/0 and 1 short, removed: 0/0/6. The same with an older job waiting for 2: it gets them, but job 14's line 2 first.
3. 5 out: 3 from Shelf A at 10.00 and 2 from Shelf B at 12.00, cost of sales 54.00, stock in the books. To 3, 1 back from each: 22.00 back, cost of sales 32.00, A +1, B +1, held 0. Both from B: 24.00 and 30.00. One to "Damaged": on hand +2, free +1. Again with lots L-1 and L-2, and with serial S-4 alone.
4. 60.00 billed by what was taken: refused, nothing written. Goods left on a closed day; books closed today: both refused, nothing written.
5. Line 1 holds 4 and needs 1, line 2 needs 2, free 0, another job holds 1: take 2, line 1 holds 2, the other job 1. Line 1 raised to 3 first: refused, 1 is missing. Lines 1 and 2 on one slip: 3 leave, line 1 holds 1.
6. Races: two slips of one press beside a slip of the waiting job (B4); choose the item beside a receipt for that job; two people lower and raise the same line.
7. Own: change, remove, restore, choose; by page, import, assistant, list step and company rule; Ben in two companies; a line without a maker; the role taken away between question and yes.
8. Described line: 0 held, 0 cost, on no bill; item chosen with 3 free, asked 1: held 1, free 2. Company B: no new words, same bytes. Each of 2, 3 and 5 once as a repair and once as a sale.
