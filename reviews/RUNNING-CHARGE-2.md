Verdict: ACCEPT
b74009ea90cea4b4bafb97ef241ea6dcd1e18c1e

Independent review, by reading only. Range: the packet's own commits c735617f3 to b74009ea9 and the hand-made parts of the merge 4b925b597. RENTAL-FORMS-1 itself is reviewed elsewhere.

## Blocking defects
None. I found no silent wrong amount, no price leak and no lock. Notes 1 and 2 are real defects that announce themselves; I would fix both before the join. Join note 1 is a must.

## What I tested the claims against
- **Figure against Generate.** Generate and the reader call one function, `reviewChargeBinding`. I compared it line by line with the old inline review at 4f929bf17: same calls, order, refusals and arguments. The page-only shortcuts (`rowRead`, `pageBatchedRead`, `readingPage`) are off outside a page, so Generate still makes every read and takes the use fence.
- **Following later presses.** `coverageAfter` leaves what `billing_record_charge_set` stores: revision +1, merged pins and customer, withdrawn lines released, closed cycle end, new lines with the current fence. A zero closed cycle stays live, as in the stored case. A stale draft is left out of "billed" and counted once in "unbilled". An issued line cannot differ from its billed cents (the issue fence refuses it).
- **Migration 0222.** `billing_quote_terms_page` has the same grant check, filters, order and limits (129 / 257) as `billing_quote_terms` (0057, never replaced since). `billing_charges_page` starts from the same values as `billing_coverage_lock`, without its insert or `FOR UPDATE`. Both: SECURITY DEFINER, pinned search_path, REVOKE from PUBLIC, EXECUTE to north_star_runtime only, company scope checked, size capped, STABLE, no lock.
- **Who sees it.** Every rule's quote, the invoice type and its lines are checked in the page's company before any amount is read; a page over several companies shows nothing. Export and queue previews leave the column out.
- **Locks.** One REPEATABLE READ, READ ONLY snapshot on one connection; no lock is taken.

## Non-blocking, fix before the join if possible
1. **Opening a list can write 25 "denied" audit rows, and shows a wrong reason.** `charge-so-far.ts:164` `maySee` checks the quote, invoice and line reads, but not the other reads the quote makes. A rule billed from hand-over to return reads the bookings under its own permission ("See <record> bookings", `ownerBookingsIds`).
   - Scenario: an accounts clerk may read the quote, the invoices and their lines, but not bookings. Opening a list of 25 orders runs 25 reviews; each is refused at the bookings read, and `PostgresSemanticQueryDenialRecorder` commits one DENIED invocation each time. That is 25 rows per look, one per look at a record page.
   - Every row then says "you do not have permission to read its quote", which is false: the missing permission is bookings. Record claims 4 ("otherwise no column and no panel") and 6 ("looking writes nothing") do not hold here. No amount is shown.
   - Fix: `maySee` also asks `previewEligibility` for each rule's evidence, parent and usage query, and withholds. Test: revoke the bookings permission in `charge-so-far-possession`; expect `withheld` and no new `trust_action_invocations` row.
2. **A list of long-unbilled records can be slow and hold up the whole server.** `untilNothingIsDue` reviews up to 61 times per rule and row. After the first review every read is remembered, so the rest is pure calculation with no pause: nobody else's request is served meanwhile. Each review also rates again from the record's start.
   - Example: 25 rows of weekly billing, 26 weeks unbilled, is about 650 reviews on one page (twice that with two rules); the worst case is 1,525 per rule. A row over 60 periods does all that work and then shows no figure.
   - The timed tests have one closed period a row, so the 3-second limit says nothing about this.
   - Fix: a work limit for the page (say 200 reviews, then the row says so), a pause between rows, and a timed case of 25 rows with about 26 periods.
3. **A false sentence.** `nothingDueYet` is true whenever the review says `notDue`, which is also the case once everything is billed. An order returned and fully billed shows "Already on an invoice CAD 70.00 ... No billing period is due yet." Show it only when nothing is billed either, or say "Nothing more is due now."

## Non-blocking notes
4. A rule billed once at the end shows "0.00 billed, 0.00 not yet billed" in the list for a unit out for weeks, and the list, unlike the panel, says nothing about why. The brief's topic is "what has been earned so far". It is follow-up 2 in the record; the owner should see that choice, because this is the main use of an "out now" list.
5. The list shows no "as of" moment; the brief asked for one. The panel shows it.
6. The form promises the column on the saved view, but the unfiltered list ("all") and any view without its own layout gain it too (`list-view.ts:376` adds it to the list itself), with the 25-row page. The preview does not say so.
7. A blank tax code stops Generate while the figure still says Generate "would still draft" the amount (follow-up 3, disclosed).
8. Rules billed from one period's meter readings stop after one period. That equals one press, but if several periods have closed the panel does not say more is owed. The record lists it as untested.
9. If a later unbilled period cannot be priced, the row shows only the reason, although Generate would still draft the earlier one. It announces itself.
10. The record page uses the first selected company when several are selected (`surface-runtime.ts:1886`); a record of the second would say "the record changed", which is untrue. The two panels beside it require exactly one company; do the same.
11. Comment in `charge-so-far.ts`: "both parts come from one snapshot". If one row's database read fails, the snapshot is dropped and later rows read a newer one. The sums still agree, since both parts use the coverage read first.

## Controls
- All 8 new controls remove the protection they name; I counted the `original` text for five of them and each occurs once. `rc2-company-boundary` mutates the shared record read, not this packet's code; genuine, but the page function's own company check has no control in the file (the record says it was tried by hand).
- The four re-pointed older controls keep the same mutation; only the indentation changed.
- No control covers notes 1 and 2.
- Generic: no industry word in runtime code; the form and the AI drafter are offered the same option from the same target.

## Join notes
1. **`billing-generate.ts` conflicts with BATCH-252, and the lost side is a double-billing guard.** BATCH-251L B1 added `unaccountedLines(...)` / `versionUnknown(plan.id)` inside the old inline review. Taking this packet's side drops it silently. It must go into `reviewChargeBinding`, after `coverage` is built and before `const customerId = first.evidence.customerId` (line 575). Then Generate, its preview and the charge so far all refuse alike. Re-point the control in `BATCH-251L.expected-red.json` (its `original` is `              throw versionUnknown(plan.id);`, indentation changes), and run it red.
2. Migration 0222 is taken (BATCH-252 is at 0226): renumber, and regenerate `db/schema.snapshot.json`.
3. Reader rung 144 is also taken by OWNER-PRINT-1; RETURN-PART-1 and SIGNED-MOVE-1 use 144 for operation readers.
4. Text conflicts with BATCH-252: `.github/workflows/ci.yml`, `package.json`, `test/helpers/reachability-producers.ts` (use `regen-shared`).

## Not verified
- Nothing was run: no test, no control, no timing. The time in note 2 is reasoned from the code, not measured.
- Whether an archived record listed through an archive filter shows an unbilled figure that Generate would refuse.
- The page on a database of 256 MB, and the 3-second limits on GitHub.
- Follow-up 1 holds: a signed-in owner cannot switch the list column on yet, so only the record page panel is reachable by clicking.
