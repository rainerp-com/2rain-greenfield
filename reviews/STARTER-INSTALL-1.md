Verdict: ACCEPT
adc01123607190366dfe6195e0d398bee3b5539a

Reviewed: the packet's own eight commits, cacd284d7..adc011236, by reading only. No migration, grant, permission, Critical path or limit is changed.
ACCEPT covers the code. The record is unfinished: see "Before it joins".

## The three questions

1. **Who may install.** The panel, preview, save and send all go through `staffFieldPreview`, whose definition read needs `customization_permission_roles()` (environment-wide Customize author). Save and send check the author again under the policy epoch, and `staff_request_customize_review` checks again in SQL. Today's link has its own author check (`staff-starter.ts`, `staffStarterInvite`). A person without the permission gets no panel or link, and a direct post is refused. Tenant and environment are bound in every new query.
2. **Second press, or a company with records.**
   - Same step, same names: the same saved change is reused and the open request is returned, so one change and one request (tested on both listeners).
   - Other names while it waits: refused. Once live: refused, whoever installed it. Two tabs or two authors racing: the release fence and parent check let one go live and the other goes stale.
   - A name already used by any record type, including a retired one or a line table, is refused before drafting. Steps only add record types; existing records and built-in lists are not touched.
3. **Is a review or approval skipped?** No. The request carries only step, names and prefix. The server fills in the Builder's own choices, which then meet the same eligibility checks, drafters, signed tokens, worker shape check, Decisions and activation. Nothing in the review, worker or go-live code changed. The new starter code writes nothing.

## Blocking defects

None: I found no silent wrong amount, repeated posting, crossed boundary, wider authority or skipped approval.

## Before it joins (conditions on the record and evidence)

- **The record has no evidence.** Line 3 says "BUILT (gates green in lane)", but the `GATES` and `CONTROLS` headings are empty and the last commit calls it a "record draft". There is no `record-claim` block, no seconds per step and no database size, though the charter and brief ask for the timings and the size. Fill these in, or correct line 3.
- Until then claim 1 (all six steps installed and traded on) has no recorded run at this SHA. The full CI run must show `starter-install.test.ts`, `starter-install-guard.test.ts` and all six controls (red, then restored).

## Non-blocking, worth fixing

1. **A step can read "Waiting" for ever.** `staff-starter.ts`, `withStarterRequests`: the page's request lines cover the author's newest 12 changes and at most 5 requests. An older request is asked through `staff_review_request_status`, which still answers APPROVED for a change the worker closed or gave up; only the request lines turn that into NOT_LIVE.
   Scenario: step 1 is approved, then closed because another change went live first. The owner sends five other changes and comes back. The panel says "Approved. The staff worker makes it live", offers no form, and a post under another name says to withdraw a request that can no longer be withdrawn. Later steps stay closed.
   It is visible and stores nothing wrong, so it does not block. Fix: read `staff_activation_give_ups` in the fallback as `staffReviewRequestLines` does. Test: a given-up step followed by five newer requests reads "Did not go live".
2. **"Exactly that step" is too strong** (`savedStarterStep`; record claim 6). It does not compare column formats, extra columns, the stock limit, progress, entered units or the invoice's amount label. A person's own design with the same labels but Unit price as money reads as the live Purchase orders step, and later steps are built on it. They are still checked and approved. Compare formats and extras, or soften the comment and the claim.
3. **A finished starter can reopen.** The newest matching live change wins. If the owner later builds another record with the same labels, step 1 points to it, and Goods receipts and the steps after it no longer match and read as not installed.
4. **"While nothing is entered" is not what Today checks.** It uses `digest.recent`, which reads only the lists behind Today's tiles, and is also empty when those reads fail. A company working only in its own Builder records keeps seeing "Start with a ready-made app" when no queue has work. It cannot be dismissed.
5. Today's text "each one approved by you or your reviewer" is untrue for an author who is not the sole owner. Say "each one reviewed and approved".
6. `starterInvitation` has no error handling, unlike the digest beside it: a failed read of this optional link fails Today for an author.
7. A starter step posted to a Builder other than Location is refused, but the page shows no reason (`starterStepPanel` is drawn only when a starter is offered). Direct posts only.

## Controls

All six `original` texts name real protections. I counted the four in `starter.ts` and `staff-starter.ts`: three in the first, one in the second, each once. Two notes:
- `starter-closed-step` inverts the check instead of removing it and fails on the panel's list. `starterChoices` separately returns null for a missing link, so the control does not prove its words "refused on preview, save and send". The guard test does assert that refusal.
- `starter-waiting-step-once` covers a second send under other names. The brief's "a step sent twice" (same names) has a test but no control; the older reuse rule protects it.

## Join notes

- Shards 189 and 190 are already used on `packet/BATCH-252` (`staff-upgrade-settles`, `owner-clicks-unit-stock`): renumber, then regenerate `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` and `repository-hygiene.test.ts`.
- Hand-merge care: `staff-field-preview.ts`, `surface-runtime.ts`, `component-registry.ts` and `app-server.ts` are also edited by BATCH-252, BUILDER-EXISTING-1 and STAFF-PUBLISH-SET-1; MENU-VISIBILITY-1 edits the last three and `surface-launcher.ts`.
- In `surface-runtime.ts` every preview check now reads `asked`, not `reads.preview`. A new Builder choice added by another lane must use `asked`, and must join the list in `app-server.ts` that a starter request may not carry.
- `learn-tour.test.ts` counts 19 submit buttons here; add the other lanes' buttons to it.
- The journey takes about 12 minutes by the record; a file may take 1,100 s. Watch it on GitHub.

## Not verified

- Nothing was run: no tests, controls, type check or browser. The journey, its amounts and its timings are read from the test, not observed.
- Whether six designs fit the test volume (the fixture does use the larger `LINEAGE_INSTALL_VOLUME`).
- The drafters, worker, approval and activation code were taken as already reviewed; I confirmed only that this packet does not change them.
