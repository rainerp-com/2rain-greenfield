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
