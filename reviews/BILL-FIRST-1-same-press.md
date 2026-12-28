Verdict: ACCEPT
9f1ef98e89466991827a084dfe04b51b0e3c007c

Git reads only; nothing run, the SQL below has not been executed. The exception is right, in the tighter form below: it reads what the bill really settled, not the names in `movements`, and it asks for every costed line of the arrival.

## 1. Why 0174 refused the pair
- Its own comment says why: "The stock writer is still the only issuer. No bill may piggyback on its authority." In 0174 the list of claims held stock claims only, so a bill's entry could only have matched a stock claim. The bill has had its own claim since 0181. What is left to protect is that the two entries are not one, and that a bill does not cover up other goods of the same transaction.
- It never compared costs. Those checks stand elsewhere, also run at the end of the transaction, and are not touched:
  - Goods and bill at different costs: `bill_claim_complete` (0348) compares the entry with the settlements and with the booked price difference.
  - A cost that changes under the bill: the arrival's clearing row is append-only, and `match_posted_source` compares it with the movement, its cost and its entry.
  - More billed than came: `billClaim.reliefExceeded`.
  - A void of the bill alone: as today, the arrival stands and 120.00 is owed again. An arrival with a live bill cannot be undone as if it were unbilled.
- Goods priced from the bill itself match by nature. That is the owner's choice for this way of working, not something this check ever caught.

## 2. The condition to build
Replace only the last line of the check (`AND NOT EXISTS (SELECT FROM platform.stock_books_claims b ...)`):

```sql
AND NOT EXISTS (SELECT FROM platform.stock_books_claims b WHERE b.claimed_xact=a.claimed_xact AND (
      NEW.reason_code='openItem.issue'
  AND (b.tenant_id,b.environment_id,b.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
  AND b.original_entry_id IS NULL
  AND b.inputs_digest<>NEW.inputs_digest
  -- a document's arrival written by this very transaction, not an older one released in it
  AND EXISTS (SELECT FROM platform.stock_accounting_obligations o
    WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(b.tenant_id,b.environment_id,b.company_id,b.transaction_id)
      AND o.document_xact=NEW.claimed_xact)
  AND EXISTS (SELECT FROM platform.stock_clearing_entitlements r
    WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(b.tenant_id,b.environment_id,b.company_id,b.transaction_id))
  AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
    LEFT JOIN platform.stock_clearing_entitlements r USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(b.tenant_id,b.environment_id,b.company_id,b.transaction_id)
      AND (m.effect<>'receive' OR m.quantity_delta<=0 OR m.reversal_of_movement_id IS NOT NULL
        OR (r.movement_id IS NOT NULL AND (r.original_entry_id=d.entry_id OR NOT EXISTS (
          SELECT FROM platform.bill_clearing_settlements s
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id,s.movement_id)=
                (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id,m.movement_id) AND s.reversal_of IS NULL)))))
) IS NOT TRUE)
```

- `IS NOT TRUE` around the whole: anything unknown refuses.
- **State `SECURITY DEFINER` and the search path in the restated text.** 0181:538 set it with ALTER; a `CREATE OR REPLACE` without it silently takes it off, and the check would then run as the runtime login, which may not read these tables.
- Keep 0248's trigger (`reason_code<>'stock.return'`) and the REVOKE.

| Case | What happens |
|---|---|
| Two bills, each its own arrival | refused: each sees goods it does not clear |
| Two bills, each a part of every line of one arrival | passes; together never more than came (`reliefExceeded`) |
| Arrival of another company | refused here, and by the plan (one company) |
| Issue, customer's return, goods sent back, company move, count, or a mirror, with an entry | refused |
| Older held arrival released in the same press | refused (`document_xact`), and by the plan |
| Arrival of two costed lines, one billed | refused |
| 6 of 10 billed, where the company chose parts | passes; 48.00 stays owed without a bill, as by hand |
| A free line in the arrival | passes: it owes nothing, so no bill can clear it |
| Void beside any stock entry | refused, as today |
| No stock entry at all | as today, the condition is not reached |
| A movement without an entry (quantity only, neutral transfer, zero value) | not seen, as today |

A finish is seen by the entry writer and not here: its goods come in at nothing, and its entry has a claim of another table (`stock_cost_claims`), which 0174 never read. `ledger_entry_planned` lets no such entry stand beside a bill.

## 3. Who can write `movements`
Only `open_item_post_claimed`, from the bill's own stored lines. No login can write or read the table, rows cannot be changed, and no caller hands in a movement. So nobody can name an arrival that the bill does not clear. The check above does not lean on the names at all: at the end of the transaction the settlements are there, so it reads those. `movements` stays needed for `ledger_entry_planned`, which runs before them. If a later restatement forgets to write it, the plan refuses.

## 4. Tests
Through the product. The plan lets the first three through, so only this check catches them; each must turn red when its clause is taken out:
1. Two arrivals in one list, the bill clears one: refused, nothing stands. (Every stock entry is asked.)
2. One arrival with 10 at 12.00 and 5 at 4.00, the bill has only the first line: refused. (Every costed line is asked.)
3. Arrival, a slip that takes goods, and the bill: refused. (`effect`)
4. The example to the end of the transaction, as the runtime login: 120.00 / 120.00 on both days. Red without the exception, and red without `SECURITY DEFINER`.
5. 6 of 10 billed: 72.00 cleared, 48.00 still owed.
6. The example, then the bill's void: the arrival stands, 120.00 is owed, a second bill of 120.00 goes.

On staged rows, as `receipt-history.ts` does, in one table-driven test, because the plan refuses these first: another company, a void beside an arrival, a released older arrival. One control is enough: the whole exception widened to "any arrival" must red tests 1 and 2.

## 5. With the two other lanes
- TAX-IN-COST-1: holds. The tax becomes a cost fact in the bill's own entry (`bill_price_book`), with no stock claim. The settlement still names the same arrival. Read as their branch stands at bce06bd445. At the join `open_item_post_claimed` must keep both changes: their tax and the column `movements`. The test their record already owes ("bill first, tax not claimed, all in one transaction") covers it: 120.00 with 8.40 not claimed gives stock 128.40.
- MADE-COST-1: holds (b4c953e098). It adds no writer of `stock_books_claims`; a finish or a waiting cost beside the bill is refused by the entry writer, as above.

## Take along
- `billClaim.postingRequired` can now be met by a person whose list brings in more than the bill has. It needs words: "This press also moves goods that are not on this bill. Issue the bill on its own." Best said in the review, before the yes.

## ci.yml in 2a61801a5
Only the derived shard tables: before and after hold the same 850 numbers, plus the new 851, none twice; every other line of the file is the same.
