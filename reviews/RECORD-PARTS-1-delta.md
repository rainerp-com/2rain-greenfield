Verdict: ACCEPT
51b597b4513829214b47ab4969ec349ca59c404c
Read (code, not run): the difference d621bd969..51b597b45 in apps, packages and test, the four new controls, the shard list; around it readKnownParts, renderKnownPart, renderPlacedPart, answersOfRecord, ledger-cost-object-read.ts, ledger_record_pl (0231), ledger_may_read (0157), ledger_cost_target_sql (0102), supplier_credits_waiting and supplier_billed_returns (0251), inventory_valued_route (0331, 0342), the withheld branches of charge-so-far.ts, the corrections read of time-clock.ts.

## Blocking
None.

## 1. Is the blocking point cured?
- COSTS: yes. costing.ts:518 tells "Not shown to you." for every wanted cost source when the page's own read asks the ledger for this record type and no answer came. For a live record on that page ledger_record_pl is NULL only for a missing right (the ledger, or the type's own read), or for the moment in which a new design goes live. With the right and nothing posted it answers "available" with empty lists, so an owner is never told "not shown" on an empty repair. The right is judged before any posting is looked at: the same words with and without.
- CHARGE: yes. billing.ts:50. The missing price right returns before any record is looked at. Who sees prices but not invoices reads "Not shown to you." too; only when too much is billed does "Billed too much so far" say its older sentence without an amount. That sentence was there before, on purpose, also on pages nobody arranged. It is no new leak.
- TIME: yes. surface-composition.ts:2517 to time.ts:110. The corrections go by the same permission as the time read, so both sources are told alike. Time stands only on record types owned by a company, so "no company" hides nothing here.
- CREDIT EXPECTED: yes for a company with one kind of return. NULL did mean both things; the second question (billed_returns) is NULL for a missing right and "0" otherwise, whatever record it is asked of. With two kinds of return one narrow case is left: Filed 1.
- The proofs take the real right away on PostgreSQL, compare a record with postings to one without, and check that Ana still reads 2.00 h and -50.00.

## 2. Does it open or break anything?
- A page nobody arranged: unchanged. An unplaced `withheld` without words stays quiet (component-registry.ts, `quiet`); the second test of record-parts-rights proves it for costs and time.
- Chosen company: costs and time say it only with one company; the cost query takes exactly one company, so several chosen cannot turn into a false "not shown".
- Rights: none is asked by a new rule; no new SECURITY DEFINER function, no migration. The answers carry no figure, name or count.
- The button: shown when its part shows, not when the part's condition says no or is withheld; still only the buttons this person is offered.
- The approver's sentence: one version is kept for each button, so a button moved to another part in the same change is not named wrongly.

## 3. Tests
None weakened. supplier-credit-edges asked for `null` without the right and now asks for `withheld` plus the same words for a supplier where nothing waits: stricter. charge-so-far only gained checks. The shard list holds the same numbers in another order.

## 4. RULE ZERO
Kept. No page, trade or record type is named; the engines answer through the shared catalogue; the renderer knows only the state. The proof stands on a type made in Customize.

## Filed (not blocking)
1. TWO KINDS OF RETURN, ONE RIGHT MISSING: still told as nothing. supplier-credits-waiting.ts:94-106, with 0251:344 (EXISTS any return kind). Undoing finished goods is such a kind too. Example: a workshop has "Return to supplier" and "Undo finish". Lee may read the undo and all costs, not the supplier returns. 5.00 waits from supplier North; on North's page the placed part says nothing. With two supplier returns, 5.00 and 100.00, Lee, who may read the first only, reads "Credit expected in all: CAD 5.00". Both were so before this lane (0251); nothing is leaked or posted, and it needs a role with one of the two reads. Smallest cure: the question also says whether any return kind that can wait for a credit is not readable; then "Not shown to you." with no rows, "Not everything is shown to you." with some.
2. ONE MORE READ ON NEARLY EVERY RECORD PAGE of a company that sends goods back. The default part asks for the credit on each type, "nothing waits" is the usual answer, and only then the second question runs, which unpacks the whole design again (STOCK-SPEED-1 measured about 24 ms for 1.06 MB). It is one statement, so the statement budget does not see it. On a page nobody arranged the answer is thrown away. Cure: ask it only where the part is placed.
3. The same sentence many times: once a company changed any part of a cost page, all defaults are placed, and who may not read the ledger reads "Not shown to you." about fifteen times under "Profit and loss". Say it once for a part, or once for each run of entries.
4. Figures that do not tie (costing.ts:203): "By account" now says "Not shown to you." to an owner who has the right, beside "Breakdown unavailable." for the months. Use the latter's words for all four. The credit part does the same when a source of costs is gone (0342).
5. `sendsBack(view, true)`: a return's costing is always 'actual' in the schema, so the new argument never changes anything. Take it out.
6. The record (docs/execution/packets/RECORD-PARTS-1.md) was not touched: it names neither this cure, nor its range, nor which gates ran on this head. Type check, lint, unit and the four new controls have to be shown green on 51b597b45, or on the join, before it lands.
Still open from the first review: its filed points on a part with several companies chosen, on a source whose engine is off, on "Billed too much so far", on a condition on the company's day, and the list of buttons in Customize that does not say a button is idle.

## Not read
The other engines' answers (supply, custody, tax, booking, voids, presses) for the same fault; the test worlds behind the new files; whether any test or control was run on this head; the rest of the lane before d621bd969, except where named above.
