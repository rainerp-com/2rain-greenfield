# Second read of DESIGN KERNEL STANDING-YES-1, at eb9a6dc707, by the same reader

ACCEPT WITH MUSTS. Read at eb9a6dc707 (difference from cacd4fa37b; only `docs/execution/packets/STANDING-YES-1-kernel.md` changed).

K2, K3 and the counter being last hold. Five musts remain; each is one or two sentences in the design. Reading only; nothing was run. TypeScript files are in `packages/postgres-provider/src`.

## MUSTS

**M1. Say how the database finds "every entry this transaction wrote" (section 5, K1).**
- `ledger_entries`, `ledger_lines` and `inventory_movement_facts` have no column for the transaction. `ledger_entries.recorded_at` is `clock_timestamp()` (0326:526).
- The usual way, `xmin` against the transaction's number, misses a row written under a savepoint. `record-writer-transaction.ts`:84–86 says so itself, and :205–210 turns a kernel's BEGIN into a savepoint.
- `age(xmin)<=0` (as in 0352:1361) also counts somebody else's later posting that committed first.
- Example: limit 200.00 for one. A taken-over page server opens a savepoint and posts a transfer of 5,000.00. A count by `xmin` finds no entry, so the 5,000.00 is not in the figure.
- Cure: `written_xact xid8 DEFAULT pg_current_xact_id()` on `ledger_entries` and `inventory_movement_facts`, as 0104, 0384 and 0406 already do. Run control 7 for the journal once with the posting inside a savepoint.

**M2. `settle` is counted by the wrong figure (section 5, first row).**
- "The open item this transaction made or lowered: its total" fits `issueBill`, not `settle`. `settle` issues a payment and uses it on an invoice (`settle-rows.ts`, `shape.issue`, then `apply`).
- Example 1: an invoice of 5,000.00 with 100.00 left. The act moves 100.00, but the total of the lowered item is 5,000.00, so an honest act is refused.
- Example 2: a payment of 5,000.00 used on an invoice of 100.00. The lowered item says 100.00, while 5,000.00 stands as paid.
- The payment is itself on the credit side, and that row says "a credit is a person's".
- Sentence: "`settle`: the payment it makes, by its size; what it uses on the document may not be more, and nothing may be left over."

**M3. The rights list still misses functions, and one line of K4 refuses honest acts (section 4).**
- **`business_calendar_read` (0073:276) is missing.** It asks for a membership and raises `calendar.readUnavailable`.
  - The review of every stock document calls it (`document-stock-executor.ts`:776). So `moveGoods` and `takeStock` fail every time for a robot.
  - `journal-turn-back.ts`:257 and `docgen-capability-executor.ts`:748 call it too.
- **`contact_open_link_count` (0140:46) and `contact_change_stops` (0353:194) do not refuse; they answer nothing.**
  - Example: `changeLink` on a record with 2 open customer links. A person reads "2 open customer links of this record stop working". The robot's review says 0, and nobody is told.
- **`stock_cost_right` (0414:57–61) "under an ask the holder's companies".** The function then asks `ledger_may` for each of those companies, and `standing_may` answers only for the company of the lease.
  - Example: the holder also has a named membership in company B. `costsWait` of 3,400.00 in company A is refused, although the holder has the right in both.
  - Cure: for any company other than `c`, ask `standing_live_grants` of the holder.
  - My first example for this function was wrong: a holder is always owner of all companies (0045:149). Only a right that comes from a role named for one company can differ.
- **`tax_granted` is not only for previews and pages.** The review inside `issueBill` calls `document_tax_preview` for a type with tax bound by `openItem.issue/v1` (`open-item-capability-executor.ts`:3383). Add it to the list, or say that such a type cannot be signed.
- Cure: add these to the list. Say that the search also covers functions that answer empty, and functions reached through triggers.

**M4. "Need no change" (section 3) and "the channel is `SYSTEM`" (section 7) cannot both be true.**
- Nearly every listed caller passes `'UI'` itself: `open-item-step-engines`, `write-off-step`, `company-act-step`, `gathered-cost-step`, `settle-rows`, `line-fill-action`, `workflow-answers`. `journal-turn-back` passes `'AGENT'` or `'UI'`.
- `issueInvocation` takes what it is given (`semantic-operation-gateway.ts`:2431, in the runtime package).
- Example: with `'UI'` and the holder as starting person, `record-changes-read.ts`:181–191 says that the owner made the change, for a posting of 5,000.00 that nobody pressed.
- Sentence: "For a run under a leased ask `issueInvocation` gives `SYSTEM`, whatever the caller says."

**M5. The accepted design was not changed, and it is not said who counts (section 6).**
- "The design says the same in its section 4 now" is not so. `STANDING-YES-1-design.md`:53 still has "the day's counter, then what the act locks". Whoever builds slice 2 reads that.
- `take` comes before the act, so it cannot be what counts last.
- Cure: change line 53, and name the function that counts after the act and the other checks.

## SHOULDS

1. **Older stock and bookings can fall away too: three places, three tables.**
   - A stock document always goes to the document executor (`inventory-posting-capability-executor.ts`:1320). `stock_attest_legacy` and `attest_booking_approval` are called only from paths that I found no act of section 11 to reach.
   - Out would go `stock_legacy_receipt`, the pair with two names, `stock_route_permitted`, `stock_cost_owner`, the changes in the three booking functions, their three checks of `HUMAN`, and control 8.
   - `booking_require_permission` must stay: `reservation_stock_keep` reaches it at the commit of any changed record, through `booking_eligible` (0091:71).
2. **Callers.**
   - `link-change-gateway.ts`:528 and 775 are missing; `changeLink` reaches them.
   - `#carryOn` in `inventory-posting-service.ts` (4016) writes a second grant under the capability's name. When goods come back onto a merged part, `moveGoods` is refused as a whole. Say that this waits for a person.
   - Three line numbers do not fit this commit: ledger is 1480, open item 1370, stock 3295.
3. **`stock_part_person` is reached by `takeStock`:** `stock-lot-expiry.ts`:98 calls `stock_expired_take` (0339:94). The result is right, since an expired lot waits for a person. The sentence is not.
4. **The day:** take the company's day at the start of the transaction, for the check and for the counter. Otherwise an act over midnight is refused and not tried again.
5. **Forcing the checks:** read the names from the catalog, as the rehearsal branch of `checkDeferredWriterConstraints` does (`record-writer-transaction.ts`:841–858, module checks under the module's role). A list by hand goes stale. `booking_stock_left` is a function, not a check.
6. **The functions that write the grants** need one argument more for the ask (0105:79, 0105:101, 0099:59). Not mentioned.
7. **Section 1, last sentence:** "for stock outside the books no grant is written" is true for older stock only. A stock document always spends a grant, also when only quantities are kept.
8. **`billLines`, `billTime`, `fillLines`:** if a button can add to a draft that is already there, count what it adds, not the total it leaves.

## Your questions, and what holds

- **K1.**
  - Foreign currency and entries with several debit lines are right: a line has the currency of its entry.
  - `ledger_lines.amount` does have a sign rule, `CHECK (amount > 0)` (0071:178). "By its size" is harmless but not needed.
  - `moveMoney` is an ordinary journal of two lines; I saw no fee. A write-off note counts whole, also if partly used.
  - I found no act of the list that moves money or stock and could be signed as `none`.
- **K2.** The entry with its operation, before and after the taking, is right. `billing_has_grant` can keep its own arm: the calls I saw ask for reads, and the act's own right is not asked there.
- **K3.**
  - The insert sees the last committed row, so the ask still looks leased while the first connection holds it. That is what is wanted.
  - An ask that ended or was taken by somebody else has another lease, or none that this transaction took. The third arm compares the lease, so such a grant is never used.
- **Counter last.** Forcing the others early refuses no honest act, if it happens where all of them are forced today, after the whole work (`record-writer-transaction.ts`:121). I see no circle through the counter.
- **Posting day.** The rule is right. `costsWait` starts at the end of last month by itself, and bank lines and monthly shares carry past days, so those yeses need days back in the signing.
- **What fell away.** Custody, `row_makes` and equipment are not needed by any act left.
- **Correction to my first read:** grants of stock documents do end after 15 minutes (0293:264).

## Could not check

- Slice 2's SQL is still not on the branch (migrations end at 0469). `used_lease`, the guards, the count, and whether slice 2 already opens `business_calendar_read` rest on the design's words.
- Whether a billing button adds to an existing draft (should 8).
