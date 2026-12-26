Verdict: ACCEPT
87c0b6a6d2b40d30b3eb1a5b20ed517339c3c3bb

Second read, only of what changed after the accepted e6caa86d3 (12 files, no merged base in between). Read by diff; nothing was run or measured by this review.

## Blocking
None.

## What was checked
1. **Same amounts, same refusals.** No SQL, no calculation and no refusal text changed. The product change is one `await nextTurn()` in `charge-page.ts` `flush` and the move of the plans' register. Each row still gets the value of its own key; a missing key and a failed load are refused as before.
2. **The pause between rows.**
   - It comes after the shared load has ended, so it holds no turn on the connection and no statement. Rows still read in the page's one read-only snapshot; that stays open for the page as before, only longer by what other requests use in at most 25 turns. It takes no row lock.
   - No hang and no second question: rows not yet released still count as running (`#settle` counts all of them before the load), so the prices are asked only when every row has asked or ended. A row takes the periods' turn only after its first reviews, when all its shared questions are answered.
   - The time others use in a pause counts towards the page's 2 seconds (`PAGE_MS`), so under load a late row may say "too long to work out together" somewhat sooner. That is the existing refusal and never a wrong amount; the first row is always worked out.
   - This cures Filed 1 of the first review, at a better place than the one proposed: a pause in each row would have let all go on together.
3. **Archived record.** No product line changed for it. `booking_endpoint` reads only `archived_at IS NULL`; the refusal is caught for that record alone and `answer`/`refused` are cleared for each record. It cannot be answered, so it cannot be billed by this way, and it hides no other row's failure: the test expects the answer or refusal of all four records, for the use and for the live answer.
4. **The moved register.** Same code, still a WeakMap keyed by the plan object, in one module that `terms.ts` and `billing-quote.ts` import by the same source path. Another company's, release's or request's plan is another object. Nothing imports the old export any more.
5. **Tests, by reading.** `charge-page.test.ts` is red without the pause (all five rows would go on in one piece, with no "other" between them). The archived case is red if the archived check is lost or if one refusal stops the page. The move changes no behaviour; `settled-plan.test.ts` and its control follow it, and the control's text occurs once in the new file. The company control names the test by its new name. The new unit test stands in `package.json`, the producers and the hygiene list.

## Filed
1. Rows of one customer wait for the same price key and still go on together after the prices, as before this packet. `admit` gives way before the charges themselves are worked out.
2. Times and gates in the record are still open (`@@TIMES@@`, `@@GATES@@`). `charge-so-far-periods`: write down the longest wait of another request before and after (limit 250 ms).
3. The "To run at the join" list below still holds; add unit `charge-page`.

---
# Earlier review (e6caa86d3)

Verdict: ACCEPT
e6caa86d3154fd152bdbcda65ba3de3f75c29dbe

Read by diff against 610cd3762. Nothing was run and nothing measured by this review. The record's times and gates are not filled in and were not judged.

## Blocking
None. No wrong amount, wider right, crossed company or wrong record found.

## What was checked
1. **Permissions.** Each restated function was compared by diff with its LAST text on the base: `booking_usage_owner` with 0325 (not 0291), `booking_owner_stock` with 0304, `booking_owner_pauses` with 0282, corrections/undone/corrected/live with 0293, `booking_owner_usage` with 0062, `booking_usage_terms` with 0126, the three price reads with 0290, `billing_projection` with 0291.
   - Bookings: person, tenant, active release and fence are asked once per question. Record present and not archived, parent chain, company, both rights (also the branch for a run) and the cursor's company are asked for EACH record, in the same order and with the same refusal.
   - The shortened storage plan keeps everything `booking_endpoint` reads: `entityId`, `lifecycle`, table name, whether `legalEntity` is there, and every parentScopedChild relation.
   - Prices: `CASE WHEN id IN (two) THEN has_grant END` counts the same two queries; "exactly two" and the company read right stay. Every caller of `billing_projection('surface-manifest')` reads `billingPlans` only.
   - Grants (compared in the schema snapshot): only `booking_owner_page` is new for `north_star_runtime`. All new internal functions belong to the owner alone. SECURITY DEFINER, search_path and time zone are unchanged on the public functions; nothing still calls the five dropped signatures.
   - Row visibility is still decided before the batch: each row passes its own gateway read first, and only then joins the question.
2. **Same figures.** One text for one record and for a page; the page asks with the values the single read uses (no cursor, 64). The five live parts already looked only at active operations of the owner's type, so the filtered list loses nothing. A record refused by name (P0001) is undone alone; `answer`/`refused` are cleared for each record.
3. **Kept plan.** Keyed by the object, in WeakMaps. A request view's payload is a deep-frozen copy made per request, so no other company's or release's plan can be met, and it goes with the request. No caller changes the shared list or a plan in place.
4. **Waiting batch.** At most 25 ids a page (limit 50). The scope names request, release, fence, query and period. The row holds no connection or snapshot turn while it waits. The later periods of a row ask with the same moment and find the kept answer, so no row waits for the batch while it holds the periods' turn: no hang found. The load runs in the page's own context and snapshot. Generate (`readsOnce`) has no page and asks alone, as before; so do reads with a cursor.
5. **Limits.** PAGE_MS, period limits and test bounds are unchanged in the text. See Filed 1 for one guard that works less well.
6. **Tests.** The eight-row test, the comparison with the old texts, the refusals and the four controls fit their claims. No older control still points at a text that 0327 replaced.

## Filed
1. **Others may wait longer while a page is worked out (please cure now; one line, no new review).** `charge-page.ts` `flush` answers all waiting rows in one go. After the use arrives, each row decodes it and works out its first review without giving way (`billing-quote.ts` `readServiceUse`, `readServiceUseArrearsCycle`); `admit` with its `nextTurn` comes only later (`billing-generate.ts:1674`). Before, every row had its own database answer, so other requests were served between two rows; now up to 25 first reviews run in one piece. Figures are not touched. The size is not measured: small for ordinary rows, but `charge-so-far.ts` itself says one heavy record can take most of a second. `charge-so-far-periods` bounds exactly this wait (under 250 ms). Cure: in `booking-owner-usage.ts`, on the page path, `await setImmediate()` (timers/promises) after `pageBatchedRead` returns and before the answer goes back.
2. An error in one record that is not a named refusal (a time-out, a broken stored value) now fails the use of the whole page; before, it failed that row, and later rows read on. It is loud and shows no wrong figure.
3. The new test does not ask an archived record on the page. That line of `booking_endpoint` is unchanged.

## To run at the join
- `test/postgres/charge-so-far-periods.test.ts`: compare its "longest wait of another request" with the base, not only green or red.
- `charge-fast`, `charge-so-far`, `charge-so-far-possession`, `booking-slot-ui`, `booking-commitments`, `dispatch-exact-set`, `booking-class-reservation`, `billing-terms-quote-gateways`, `prepared-bills-safety`, the several-units tests; unit `settled-plan`.
- The four new controls and the nine older ones that now name 0327 (not run again by the lane).
- Schema snapshot check, and `regen-shared --check` after the migration number is settled. If another branch restates one of these functions, 0327 must start again from that text.
