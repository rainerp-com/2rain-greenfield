Verdict: ACCEPT
48aeaf807511bdb523dea214e3957e041679bd99

Read: `git diff 817c849c7..48aeaf807`, the code it calls, and migrations 0119/0120. By reading only; nothing was run.

## Blocking defects
None. I found no silent defect of medium or higher severity.

## The three questions
**1. What a design may be approved as (`matchesLinkedDocument`): holds.** The option members are taken out only to find
which boxes were ticked. The whole change is then rebuilt from the parent release and compared with the stored patch, options included
(`linked-document-draft.ts`, `matchesPostedChange` with an invoice, the last `isDeepStrictEqual` without). So an asker who may
approve, Take without its state, a cost link to another type, a missing time rule, a duplicate member and a changed payment all fail.
The save token also covers the full patch. With no box ticked, the built change is the same as before.

**2. Ask for approval: holds on authority.** It calls the existing `submit`. The service checks, in the record's stored company, that the
asker holds the move's own permission; SQL refuses a self-decision; and the move consumes a decision only for the same
record image, arguments, release and fence. The page grants nothing and moves nothing. Defects that announce themselves: N2, N3.

**3. Tasks when a section is unread: yes, a person can now finish tasks they could not (N1).** They see nothing new (an unread section
has no rows), and each operation is still authorized by the server.

## Non-blocking (most important first)
- **N1. The relaxed task refusal reaches far beyond clocking in; the record does not say so.** `taskUsesSections`
  (`surface-composition.ts:1462`) is false for 57 of the 79 step tasks in `apps/web/release/app.authored.json` (my count). 31 of them are on
  pages that have sections: sales order *Invoice*, purchase order *Bill* and *Place order*, *Void invoice*, *Void bill*, *Issue credit*,
  payments, stock count *Review* and *Cancel*, *Merge into another item*. These act on lines without binding one. Example: a role may invoice but
  not read order lines (or that read fails once). Before, *Invoice* answered "unavailable"; now it can be confirmed and it posts every shipped,
  uninvoiced quantity while the lines section shows an error. The amounts come from storage and are right, and the permission is held, so this is
  not blocking. But it narrows a refusal added on purpose (314247468). Fix: relax only tasks whose steps are all `timeClock` operations, or
  have the owner of the rule accept the wider effect and list these tasks. Test: the sales order *Invoice* task with a failed lines section.
- **N2. A stale request blocks asking again (loud, recoverable).** `surface-runtime.ts` (`has('PENDING') ? 'waiting'`) does not look at the
  version. Ask at revision 3, edit a line, press Open: "waiting for approval", with no button to ask again, although the ask page said "If the record
  changes ... ask again". The approver gets "Decline this request to clear it"; only then can the person ask. Any new design going live does the same to
  every waiting request, because requests bind the release and fence. Fix: offer Ask when the waiting request is not for the present version.
- **N3. "Changed after it was approved" can be false.** An unused old approval stays APPROVED for ever and is tested before PENDING. After
  "changed" and asking again, the next press goes to the confirmation, is refused, says "Ask again", and asking answers "already waiting". The
  same sentence shows when the application changed, not the record; when the approver lost the permission; and when the history could not be read.
- **N4. A colleague cannot use another person's request from this page.** `move_approval_worklist` (0120) shows a request only to its asker or an
  approver. A second person who may open the job sees "Ask for approval", then "already waiting ... or approved". Before, they could confirm the
  move and use the approval; the engine still allows it. Fix: go on to the confirmation when `submit` answers ALREADY_REQUESTED.
- **N5. A changed word in `applyTimeEntries` breaks replay of old designs (loud).** `time-clock.ts:454` now writes "Clock in on Jobs", not "Jobss",
  while applying a stored patch. `#reproduce` re-applies the whole chain and requires the same release root. A company that already
  published time entries on a type whose name ends in "s" then gets CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE on every later design and on
  upgrade. Pre-tenant this is a re-baseline (ADR-0066), but check the pilot and demo companies before deploying. Fix: keep the applied
  label as it was, or record the label in the patch's choices. Test: replay a "Jobs" chain recorded before this packet.
- N6. The approval does not cover billing: the drafted *Bill lines* button has no state gate, so a Draft job can be invoiced before it is approved. The
  preview claims only stock, which is true; add a sentence.
- N7. Lines added after the approval are not approved again; stock for them can be taken while the job is Open. The preview does not claim otherwise.
- N8. Ticking time entries also sets business-wide time rules the first time. The preview does not say they are business-wide or that
  clocks open over 12 hours are marked; `timeClockRulesSentence` already has the words.
- N9. A declined request shows only "needs an approval"; the asker is not told it was declined or why.
- N10. Asking answers the POST with a page, not a redirect: a browser refresh asks again and shows a refusal. No second request is stored.
- N11. `plural` leaves every label ending in "s" alone, so "Glass" reads "Clock in on Glass". Cosmetic.

## Checked and found sound
- Take with an approval is limited to Open in the binding (`takeIn`), not only on the page. The apply step refuses a take that can run before the approval.
- Cost on the record uses the only manual journal that can still name a type; with none or several it is not offered. It adds a link, not a posting rule.
- The payment is the same set of members as the later "New customer receipt" design, rebuilt and pinned against the parent. Its prefix must differ
  from the invoice's.
- The staff clock (`pilot-composition-root.ts`) shows only the signed-in person's own open entries; a record's title appears only through their
  ordinary read. Clock out checks same origin and takes the person from the session.
- Role words are display only: the ID is stored, and preview and save use the same function.
- No migration, GRANT, REVOKE or SECURITY DEFINER change. No permission widened: publishing adds "Approve Open", "Clock in on" and
  "See ... time" as existing members do. No industry word in runtime code (only in comments). No ruling on tax, the variance role or currency.
- The drafter parity table counts the boxes: two are inputs the drafter has, time entries is an exception that already existed.

## Controls
- All 7 `original` texts, and the re-pointed `combined-plan-issue`, occur exactly once. The re-pointed one keeps its mutation (costing forced to `withCost`).
- Not product controls: `repair-click-wrong-amount` and `repair-click-request-beside-browser` change the test's own steps. They prove that the
  journey notices, not that the product refuses. The lane brief asked for them; do not count them as protection of an amount.
- `linked-options-replay-compares-whole` covers only designs with an invoice. The path without one has older controls (BUILDER-DOCUMENT-1,
  BUILDER-STOCK-CHOICE-1).
- `repair-click-technician-beyond-role` removes the company membership test for every permission, so it is genuine but broad.
- `task-with-section-still-refused` tests hand-made actions; no control or test covers the built-in tasks in N1.
- Missing: tests with two requests on one record (N2, N3) and with a second person (N4). The new page test feeds one status at a time.

## Join notes (`git merge-tree` against each tip)
- With BATCH-251L, STORAGE-ON-1, RENTAL-FORMS-1 and UNIT-STOCK-2: `package.json`, `run-matrix.sh`, `reachability-producers.ts` and
  `CLASSIFIED` (1503 here; 1541, 1516, 1530, 1535 there; recount).
- With DEPOSIT-HOLD-1 and GO-LIVE-WAIT-1: `package.json` and `reachability-producers.ts`.
- With UNIT-STOCK-2 also: `linked-document-draft.ts`, `staff-field-preview.ts`, `ai-builder-parity.test.ts`. Join by hand: any new member it adds
  must be read in the filtered `members`, not in `parsed.patch.patches`, or the replay refuses the design.
- With OWNER-DISTRIBUTION-1: `test/helpers/owner-clicks-designs.ts`.
- Shard 180 is also taken in BATCH-251L, STORAGE-ON-1, RENTAL-FORMS-1, UNIT-STOCK-2, OWNER-DISTRIBUTION-1 and GO-LIVE-WAIT-1. Repack.
- `surface-runtime.ts`, `surface-composition.ts` and `component-registry.ts` merge without a conflict in most rows: read the result.
- The preview says "Time is not priced or posted". LABOUR-COST-2 (in BATCH-251L) can value clocked time on such a record; it still does not
  post it. Change it to "Time is not posted" when joined.
- `learn-tour.test.ts` counts primary buttons in `surface-runtime.ts` (now 4): recount if another row adds one.

## Not verified
- Nothing was run: no unit, PostgreSQL or browser test, no control red, no type check, no CI. The record's gate counts are its own.
- The real wording and layout of the pages, and the journey's timing on GitHub shards.
- Whether any pilot or demo company already has time entries on a type ending in "s" (N5).
- Whether the invoice, bill and count operations refuse by themselves a person who cannot read the lines (N1). I read the page and policy path,
  not every posting service.
