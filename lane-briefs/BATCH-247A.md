You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-247A from origin/claude/batch-246b (newest tip). Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-247A. TOPIC: integrate three accepted packets on top of batch 246b, so that the next batch is nearly ready when 246 lands. You are the integrator: no new features, only merges, the named fixes and evidence. Record: docs/execution/packets/BATCH-247A.md, same form as a packet record. Critical: posting, migrations.
MERGE IN THIS ORDER, each with a merge commit, each pushed when typecheck is green:
 1. origin/packet/ACCOUNTING-WIRING-2 at 5d4166341 (contains ACCOUNTING-WIRING-1). Its migration 0200 becomes the next free number after the batch's, AND leave the number directly after the batch's last one free for packet/HOLD-WRITERS-1, which lands in batch 246 and uses 0203: so yours starts at 0204. Re-point the 21 manifest entries. Rebuild the release on the batch's lineage.
 2. origin/packet/PUBLISH-SET-1 at e44be8b90 (shards 119 and 140 to 142: 140 to 153 are taken by the batch and HOLD-WRITERS-1; take the next free ones).
 3. origin/packet/SHARED-RECORD-TYPE-1 at 39cec0f9c. Follow every integrator watchpoint in its review, below: the early checks run on the RESOLVED change; the same report text in draft, reviewChange and approve, or the shown text and the bound digest diverge; the per-member sections also on reviewChange.
Shared files (package.json, snapshots, ledger, producers, counts): take the batch side, add the packet's own rows, then node scripts/regen-shared.mjs. Never resolve a conflict by dropping one side's behaviour: list each hand-merged function in the record with what survives from each side.
NAMED FIXES, each with a test:
 a. SHARED-RECORD-TYPE-1 F1: "already there" compares only the LAST existing rule of that name, so a rule that was later taken off is not reported as there. Add a control. F2: the report says who chose.
 b. ACCOUNTING-WIRING-2 N1: with more than 50 outstanding items and a difference, page 2 opens: the not-completable refusal comes before the reference checks.
 c. PUBLISH-SET-1 follow-ups that are a few lines: one copy of the "none detected" sentence; the assistant shortens a long effect list and says how many more.
EVIDENCE on the merged tree: typecheck, lint, all architecture suites, the unit suites the three touch, their PostgreSQL files, every control of the three packets red and restored (a re-pointed control that does not go red is a finding, not a nuisance), schema snapshot. Say what you could not run.
Do not merge HOLD-WRITERS-1; the orchestrator brings the final 246b in later.

===== REVIEW: SHARED-RECORD-TYPE-1 =====
VERDICT: ACCEPT 39cec0f9c

Round 2 of SHARED-RECORD-TYPE-1: delta `bf645ee5f..39cec0f9c` (code head `9bd5741e6`), read-only (`git show`/`git diff`).
Nothing was executed: every statement is **traced in code, not run**. `R:` = `packages/customization/src/record-type-reuse.ts` at the tip.
No production defect that does silent harm and no false control found. Two narrow report-accuracy items and the
integration notes with PUBLISH-SET-1 below should ride the integration batch; none blocks.

## Round-1 items

| Item | State | Where |
| --- | --- | --- |
| H1 first line table `_lines` | Closed | `R:302-310, 346-353` (position, catalog lines count as first), `R:805-821` exact IDs, `R:1026-1047` resulting position and collision. Only `apply/line-table.ts` makes child tables, so position agrees with apply. |
| H2 compare after every type choice | Closed | phases `R:602-689`; link target through `rewriteExact` `R:1133-1137`; rules through `rewriteMember` `R:1284`. Share Invoice + keep both Jobs now asks "target differs". |
| H3 same-kind rules | Closed | key = kind + label/action/"changes" `R:143-146, 381-385`; keyless repeats numbered; two of one name refused `R:1266-1271`; a rule the type lacks is a question, applied only on `add` `R:1314-1319`; a differing same-named rule can only be left out. |
| H4 report | Closed | names type and each target (`R:1588-1606`); stored in the payload (`patch.ts` `reuseReport`), so it is inside the payload digest; appended to the reviewed text at draft and at approve (`customization-service.ts:2841, 3478-3487`); status list carries it and offers "Review sharing" (`customize-screen.ts:1583-1586`); `reviewChange` re-renders it; an incoming `reuseReport` is refused (`customization-service.ts:2452-2458`). |
| M1 uncompared members | Closed, stricter than asked | `about` + `SUBJECT_KEYS` `R:131-140, 267-271`; anything not in `UNDERSTOOD_RULES` is refused by name unless the chain holds the identical member `R:1296-1300`. Stock, fill, layout, list view and choice bindings are therefore "leave out only", not a question. |
| M2 label references | Closed for currency (`R:981-1019`) and lifecycle dependents (`R:1320-1325`). One soft spot below (L2). |
| M3 current form | Closed for later choices and later line fields (`R:329-337, 355-365`); fields built by other kinds compare as "kind differs". Not for reversed rules: see F1. |
| M4 required field | Closed `R:918-924`. |
| M5 unknown / duplicate / two-onto-one | Closed `R:581-600, 743-777, 892-899, 1173-1179`. |
| M6 keep-both exact identities | Closed `R:780-802, 1367-1385`. |
| M7 hand channel | Closed: "Add record type" with a taken name and "Bring in a set of changes" open the sharing form (`customize-screen.ts:1330-1339, 1423-1460, 3057-3176`). |

## Rulings
- AI only proposes; owner sees every target, mapped, added and left-out part before approval: holds (the draft is not live; review page and bound text list all parts). Wording nit F2.
- A person can choose in Customize: holds.
- Change to approval, lifecycle, posting = explicit question; stock and layout = refused by name, leave out only (stricter; say so to the owner).
- Report stored, bound, shown on every route: holds for draft page, status list, reload and approve. The staff Decisions path cannot review change sets at all (filed by the lane).
- A member the check does not understand is refused by name: holds.

## New shapes tried
- Three types sharing names (two shared, one kept; a kept label equal to another incoming or kept label): refused or mapped correctly; maps are single-pass, so `A->B` and `B->C` do not chain.
- Second line table; swapped positions; existing has none and the first incoming table is left out (the second becomes `_lines`, references to the left-out one still refused via `locals -> null`); an added label that would collide with the positional ID is asked (`R:1038-1046`).
- Formula holding an ID: derived-value and calculated expressions are structured, so IDs are rewritten; onto an existing type such members are refused unless identical. Template text is free text (500 chars): not rewritten, not checked (see Not checked).
- Two members of one kind: refused or numbered, never collapsed.
- Draft on an older base: resolve reads the active chain, recording rechecks the revision under the lock, `reviewChange` and `approve` refuse a changed parent.
- Report edited or missing at approval: it is part of the stored payload and its digest; approve re-reads it and binds it; a caller cannot supply one. If the status read of a payload fails the list falls back to a plain Approve (error swallowed, `customization-service.ts:1740`), but `approve` reads the same payload and would fail too.

## Findings (none blocking)
- **F1 (Medium, narrow) "already there" can be said of a rule that was later reversed.** `R:1285` matches any identical existing member, not the last of its name. Scenario: business A put an approval on Issue and later took it off (two `requireApproval "Issue"` in the chain). B brings approval on Issue: reported "already there", dropped; the approval is in fact off. Same for `addLinkedStep` then `remove:true`. Harm: a control believed present, not a wrong amount. Smallest fix: among existing rules of the same key compare only the last; if the identical one is not the last, ask.
- **F2 (Low) "(the owner's choice)"** is written on a rule applied by `add` even when the model sent the choice (`R:1331`). The owner still sees it before approving. Say "chosen in this draft".
- **L1** A link or stock binding on an incoming line table is not compared, so a new line table with an Item link cannot ride a shared type: refused by name, add by hand afterwards. Safe; a real limit for order-like types.
- **L2** Added line table: a line money field reading a left-out header currency falls back to the label (`R:1049-1050`) and binds to the existing type's currency field of that name. Only reachable by explicitly leaving out a currency field.
- **L3** Part names are matched by 40-character slug (`R:737-739`): two rules whose names share the first 40 slug characters share one choice.
- **L4** Sharing form: a type-level question (ownership differs) has no hidden input, so later part answers of that type are dropped by `reuseFromForm` (index gap, `customize-screen.ts:3147-3151`). Result is a refusal, and that case can only be "keep both" anyway.
- **L5** `proposeRecordTypeReuse` on the service has no author check of its own; reachable only through Customize.
- **L6** The combined-business entry is now a one-member change set with a report, no longer the bare link: "byte-identical" from round 1 is replaced by "same members" (lane re-ran publish 1-13, rental, stock).

## Controls
14 entries, each original text occurs exactly once in the tip file; each mutation removes the guard its claim names. Not re-run here. No control covers "report bound at approve" or "incoming report refused"; the PostgreSQL test covers the stored report.

## Where this meets PUBLISH-SET-1 (e44be8b90) — for the integrator
1. `patch.ts` `changeSet`: both edit it. Keep the lane's `min(1)` + `superRefine` (one member only with `reuse` or `reuseReport`) and both keys, with PUBLISH-SET's cap of 100. PUBLISH-SET's member loop in `parseCustomizationPatch` (memberIndex/memberTitle) must accept a one-member set and must not treat `reuseReport` as a member.
2. The lane's "more than 16 at once" refusal reads the constant (`R:1476-1486`): after the merge it becomes 100 with no code change. Decide whether that is wanted; if a test pins "16", it will move.
3. `#draft` ordering: the lane resolves `reuse` right after the staleness check. PUBLISH-SET's new early checks (`oversizedChange(provisional)`, member checks, the per-member preview) must run on the **resolved** change, not on the incoming one that still carries `reuse` (apply refuses that shape).
4. Size: the report is inside the recorded payload, which PUBLISH-SET limits to 64 KiB. A large shared set plus its report can hit that limit after resolution; make the refusal name sharing. Report parts are capped at 128 per type.
5. Review page: both rewrite the same `renderDraft` line; keep `reuseSummary` and `changeSetEffects`/`changeSetMembers`. `reviewChange` (reload, status list) returns no `changeSet` preview, so after the merge that route shows the report but not the per-member sections: add them or the two routes differ.
6. Approval binding: keep `withReuseReport` at draft, `reviewChange` and `approve`; if PUBLISH-SET changes the rendered text for sets, all three must change together or the shown text and the bound digest diverge.
7. `apply.ts`, `test/helpers/combined-business.ts`: both edit. PUBLISH-SET's set builders flatten recorded sets; flattening drops `reuseReport` (fine in tests, not for any product path that re-publishes a recorded set).
8. `status()` now reads the payload of every drafted change set; with 100-member sets watch the list time.

## Not checked
- No unit, PostgreSQL, expected-red or typecheck run by this review; lane runs were on Node 22.23.5, not the 22.22.2 pin; full CI, browser suites and `dependency-boundaries` not run by the lane.
- IDs inside free text (document template text, workflow or logic source) under keep both or a differently named type.
- Zod behaviour of a refined object inside the discriminated union (lane reports typecheck and 664 unit tests green).
- Platform-upgrade replay of a recorded set carrying `reuseReport`.

## Owner rulings
1. Stock, fill, layout, list-view and choice members are refused ("leave out, add by hand") rather than asked. Recommended: accept for now; make stock and line links comparable in a follow-up (L1), since order-like types need them.
2. After PUBLISH-SET-1, should a sharing change be allowed up to 100 members? Recommended: yes, same cap as any set.


===== REVIEW: ACCOUNTING-WIRING-2 =====
VERDICT: ACCEPT 5d4166341

Reviewed: origin/packet/ACCOUNTING-WIRING-2 at 5d4166341 (code head e6409bbb2), the fix round `b6a15e206..5d4166341`, and migration 0200 as a whole against 0199 and 0189. Read-only in /home/rvham/2rain-fix242 (git fetch, show, diff, log, merge-tree --write-tree; nothing checked out, nothing run).
Nothing was executed by me: no test, no control, no pnpm. Every statement is from reading SQL and code. The lane's green counts and its 26 red runs are its own.

Why ACCEPT: no production defect of medium or higher and no false control found. Every item of the first review is closed, M1 included. The two findings below that matter (N1, N2) fail closed and are follow-ups, not merge conditions. H1 to H4 are integration work the orchestrator must do at the merge.

## Findings

### Low

N1. With more than 50 outstanding items and a month that cannot complete yet, pages 2 and up cannot be opened.
   - Where: packages/postgres-provider/src/bank-completion-review.ts:469-487. The page-reference checks (469-476) run before the "cannot be completed yet" refusal (481-487). A refused review returns no `carried`, so the reference is never kept (apps/web/src/surface-composition.ts:3818-3824).
   - Scenario: 55 cheques outstanding, difference 5.00. Page 1 is refused "This month cannot be completed yet … 55 outstanding items (page 1 of 2, items 1 to 50; Edit inputs and type page 2 for the next)". The person types page 2 and gets "Open page 1 first". Page 1 is refused again. Items 51 to 55 cannot be listed until the difference is zero, which is when the person most needs them. The comment at 478-479 ("the items stay reviewable page by page") is not true past page 1. The page test only covers page 1 of this state (test/postgres/bank-reconciliation.test.ts:3074-3085).
   - Nothing completes wrongly; no Confirm is offered in this state.
   - Smallest fix: move the not-completable refusal above the two reference checks. A refused review offers no Confirm, so it cannot mix two lists into a confirmation. Add one page assertion for page 2 in that state.

N2. A deposit voided by mistake after its month was completed leaves an item that is carried on every later completion.
   - Where: db/migrations/0200_bank_completion_review.sql:502-511 (ruling B ii admits the void), :64-66 (a pair with a matched entry never nets).
   - Scenario: the deposit is matched in completed March. The owner voids it dated 4 April, but the bank never returned the cheque. The void (-D) has no statement line, so it is an outstanding item of April, May and every month after. There is no un-void. Depositing the receipts again adds +D, which is also carried forever; the two sum to zero but neither can be cleared. Before ruling B this void was refused, so the state is new.
   - Cash and every month's figures stay right to the cent; each month still completes.
   - Smallest fix (follow-up, needs a design read): let two unmatched book lines of the same account that sum to zero be cleared against each other with a reason, or add this case to BANK-CLOSE-CHECK.

N3. A void dated inside the statement month, when the bank shows the return the next month, blocks that month until a manual entry is posted.
   - Where: 0200:314-318.
   - Scenario: the deposit clears 29 April; the bank returns it 2 May; the owner dates the void 30 April. As of 30 April the pair nets, the April statement has only the +D line, so matching the deposit alone is refused `bank.depositVoided` and no pair is offered (0200:417-421). April completes only after a manual wash entry on the bank account. Dating the void 2 May (the natural date) works.
   - This is what is left of M2. Fails closed, by name. Follow-up with N2.

N4. A deposit matched on a month that is still open cannot be voided with a later date.
   - Where: 0200:504-507. March is matched but not yet completed (the usual state in mid-April); the cheque bounces 4 April; the void is refused `bank.depositReconciled`. The person must complete March first, or unmatch, void and match again. The record says so. The page words for this refusal were not traced.

N5. A completion that starts and finishes while a void is in flight is not serialized.
   - Where: 0200:491-496 locks the reconciliation rows that exist when the void starts. A statement imported, matched and completed between that lock and the check at :508-510 is not seen, so a void could be dated into it. It needs a whole month reconciled inside one statement's run time. The result is the known BANK-CLOSE-CHECK state (a line dated into a completed month), not a new one.

N6. Control `intercompany-partner-company-unreadable` kills at the resolver, not through a product path.
   - Where: test/postgres/ledger-intercompany-gateway.test.ts:462-474. With the check removed, the post review still answers `ledger.unavailable` three times (the step's own check, 0200:568-569), so the red comes from calling `north_star_internal.ledger_intercompany_company` directly. The claim says exactly that, so it is honest. The product path that shows the harm is designation (a real unreadable partner with a made-up own account read `ledger.intercompanyAccountUnknown`, an unknown partner `ledger.unavailable`; 0189:311-315). One assertion through `ledger_apply_intercompany_designate` would make it a harm control.

N7. Control `bank-review-pages-one-state` changes the revision, not the items.
   - Where: test/postgres/bank-reconciliation.test.ts:3135-3152. Line 1 is unmatched and matched again, so page 2 would list the same items. The assertion (the stale page is refused, no `preparedId`) is the guard's observable behaviour and goes red for the right reason; a cheque posted between the pages would show the mixed list itself.

N8. Record: `CLASSIFIED` is given as 1375 in "Review items" and 1374 in "Gates". The file says 1374 (test/architecture/expected-red-live-target.test.ts:814).

## What was asked, point by point

1. Every review item is closed.
   - M1: the `stale` and `wrongTotal` calls carry the current reference (bank-reconciliation.test.ts:1789-1791, 1808). Unmutated, the count check at 0200:194-196 still refuses first. With `RAISE NOTICE`, the token is a string and equal, so the month completes with a confirmed count of 1 and two stored items; the failure text "a month completed with outstanding items the person did not confirm: admitted" is then true.
   - M2 and L0: 0200:309-318 (pair in one step) and :491-511 (void after the latest completed month). M3: test at :1756-1775 and control `bank-match-review-read-check`. L1: bank-completion-review.ts:467-476. L2: `coverage`, :133-143 and :506. L3: surface-composition.ts:4139-4146 and 4500-4510, page test :3239-3247. L4: bank-completion-review.ts:481-487 (see N1). L5: 0200:552-553 and :568-569. L6: see point 6. L7: 0200:433 and bank-completion-review.ts:257-278. L8: the index gains exactly one entry from the base, and the file's SHA-256 equals its name (e74102ef…).

2. Bounced deposit (0200:58-75, 309-318, 474-533; 0199 reopen 953-980, discard 1059-1090, figures 873-900).
   - Voided into a later month: admitted only when every live match of the deposit is on a completed reconciliation and the void is dated after the latest completed period end of that account and currency. Dated on the period end: refused (`day <=`). The completed month reads nothing dated after its end and its match stays live, so its figures and stored items do not move. The void is the next statement's open line because a pair with a matched entry does not net.
   - Matched together only: a netted entry is refused unless the same step's list holds its pair's entry. After the first of the pair is inserted the second is no longer netted and passes on its own checks (amount, date, account). Any refusal rolls back the whole step.
   - Boundary: netted means the void is dated on or before the period end, which is also the last date the void may be matched. Not netted means the deposit alone may be matched. No date falls between.
   - Matched twice: `bank.entryAlreadyMatched` and the unique index, unchanged.
   - Two voids: the second waits on the deposit row and is refused `bank.depositVoided`.
   - Completion against void: the completion holds the reconciliation FOR UPDATE and the void takes it FOR SHARE first, so one waits. Void first on an open month: refused. Completion first: the void sees the month completed and is admitted when dated after it. A void into an open April changes April's items, so a completion already reviewed is refused `bank.outstandingChanged` or `bank.reviewChanged`.
   - Reopen against void: same lock. Reopen first: refused. Void first: March reopens with the same figures. I walked reopen, unmatch, match again, discard, and April reopened then discarded; figures stay consistent in each.
   - Lock order is reconciliation, deposit, writer in match, void and complete. I found no reversed pair.
   - Left open: N2 to N5.

3. The page review.
   - One read gives the items, count, total and reference (0200:221-248). The bound inputs are that read's reference, whatever was typed or carried (bank-completion-review.ts:498-503; surface-composition.ts:3825-3830 lets the review's inputs win).
   - "all N items" uses `items.length`; the stored set is the same list, because the apply recomputes the reference under the lock (0200:200).
   - A carried reference is only compared with the fresh one and never bound, so it cannot mix two states. Forging the current reference on page 2 skips page 1 only, which ruling C allows.
   - With a difference or an unmatched line the apply refuses under the lock (0200:189-192) and the page offers no Confirm.

4. Intercompany.
   - A partner code resolves only for a person who may read it or post intercompany in it (0200:552-553). The step refuses `ledger.unavailable` for an unknown partner, an unreadable one, the company itself, and a partner without the post permission, all before the amount, date or any account code is looked at (0200:563-573).
   - The page maps that one code to one sentence (intercompany-review.ts:45-48). A refused post rolls back, so a retry reads the same.
   - Designation gets the same fix through the resolver.
   - Timing: the paths differ by two permission lookups; not measured.
   - Both companies' lines: the digest covers both companies, currency, date and all planned lines, and the post re-plans (0189:270-276, 337-343; unchanged).

5. Replaced bodies, by diff against the latest predecessor (only 0199 and 0189 define them).
   - `bank_apply_deposit_void`: the lock statement and the widened condition, nothing else.
   - `bank_apply_match`: `pair_entry`, the known-entries call, the reset and the three-part condition.
   - `bank_apply_complete`: the three keys, the known-entries call and the two confirmation checks.
   - `bank_outstanding`: the null-entry refusal. `bank_open_lines`: the one predicate.
   - `ledger_intercompany_company`: two lines. `ledger_intercompany_step`: two lines.
   - Language, volatility, SECURITY DEFINER where the predecessor had it, and `SET search_path = pg_catalog, pg_temp` are the same on all fourteen routines. All fourteen are revoked from PUBLIC (0200:575-591). Two GRANTs, both reads, to north_star_runtime. Replaced routines keep 0199's grants.
   - `bank_entry_netted` is dropped; its only caller was `bank_open_lines`.

6. Controls.
   - All 21 entries that target 0200 have an `original` that occurs exactly once in the file. No entry of any manifest targets text inside a 0199 or 0189 body that 0200 replaces (scripted over every manifest).
   - The 11 new ones and the 5 re-pointed ones each turn off the stated guard, and the named assertion then observes the stated outcome, with the two notes N6 and N7.
   - L6: the claim is honest. The resolver control is renamed "first of two guards". The storage control removes the two foreign keys and a row with company B's accounts for company A is stored.
   - Other packets' 0189 controls (intercompany-1, intercompany-2) mutate the engine post, the reverse, the consolidated read and the apply's digest check. None of those bodies is replaced, and their tests do not pass through the two replaced functions in a way that hides the mutation, on the text.
   - The changed existing test (void date 2026-04-02 to 2026-03-31, :945-948) is justified by ruling B: the month is completed at that point, 2 April is now admitted under its own test, and 31 March is the period end.

7. Merge hazards.
   - H1. origin/claude/batch-246b is at f835d1172 now (d772dd70d is its parent). It takes 0200 to 0202, so this 0200 becomes 0203 and FIXED-ASSETS' 0201 becomes 0204. 21 manifest entries name `db/migrations/0200_bank_completion_review.sql` and must be re-pointed with the rename, with the schema snapshot.
   - H2. Trial merge with 246b conflicts in app.authored.json, app.compiled/index.json, package.json, expected-red-live-target.test.ts (`CLASSIFIED` 1374 here, 1370 there), repository-hygiene.test.ts, reachability-producers.ts and inventory-definition.test.ts. Rebuild the release once from the merged base. Recount `CLASSIFIED`. Keep producer order in the package.json lists.
   - H3. No semantic clash found with 246b. Its 0201 only flags existing grant rows; the manager keeps the intercompany and bank permissions, so the new one-company test, which copies the manager's grants, still has a real holder. Its three migrations call none of the replaced functions.
   - H4. FIXED-ASSETS-WIRING-1 (8d5b025a6) sits on b6a15e206 and does not touch 0200, the bank or intercompany tests, or the page code. Its 0201 calls none of the replaced functions. It conflicts in app.compiled/index.json and `CLASSIFIED` (1379). Its index still lists the two release files this round deleted (4638584… and d887f709…), so its release must be rebuilt on top of e74102ef…. It imports `bankStepInputs`, which is unchanged.
   - H5. POSTED-FREEZE-1 (7acf2016e) has no migration and touches none of these files. It conflicts only in package.json and reachability-producers.ts.
   - H6. This packet adds no PostgreSQL test file, so no shard assignment changes. bank-reconciliation.test.ts grew by two subtests and a longer page test; its shard time was not measured.

## What I did not check

- Nothing was run: no PostgreSQL file, no control red, no typecheck, no trial merge build.
- Timing of the intercompany refusals.
- The page words for `bank.depositReconciled` and `bank.depositVoided` on the Void and Match Tasks.
- The row-security policies under the new FOR SHARE lock (the lane's green run covers them).
- The schema snapshot beyond what the migration implies; the byte content of the compiled release beyond its hash and the index.
- Playwright, full CI, fresh-tenant replay.
- The cost of `bank_open_lines` per statement line (already a follow-up).
- The 25 unit failures the record says are on the base too.

## Owner rulings

1. N2: may two unmatched book lines of one bank account that sum to zero be cleared against each other with a reason (for a void made by mistake)? Recommended yes, as a follow-up with a design read.
2. N4: should a void dated after the period end be admitted while the matching month is still open? Recommended no for now. The month's review would change under the person; completing first is one step.
3. Rulings A to D are as built. Nothing found asks to reopen them.


===== REVIEW: PUBLISH-SET-1 =====
VERDICT: ACCEPT e44be8b9013a53026a20678c2e6fd112adecd3c9

# PUBLISH-SET-1 — delta confirm (round 2) and the ci.yml Critical read

Range `eb6ee1409..e44be8b90` (`origin/packet/PUBLISH-SET-1`, record-claim head `3654b1451`). Read-only: `git show` / `git diff` / `git grep`. Nothing was run; the lane's "17/17 MUTATION_RED" and test counts are its own report.

## Result

M1 to M4 are closed, the three rulings are kept, the controls are genuine, shard 119 is within budget, and I found no new production defect. Nothing blocks.

## M1 to M4

- **M1 closed.** `change-set-preview.ts` `withoutReleaseTail` drops only the renderer's three closing lines, and only when they are the blank line, "Stored data:" and "Rolling back". A blank line inside the text no longer cuts the section. The new test drafts a signature slot whose consent has two paragraphs and requires the second one in the section and in the preview text.
- **M2 closed.** `signature-consent.ts:18` has its own `CONSENT_PLAN_MAX_STEPS = 16` and no longer imports the set cap. `test/unit/signature-slot-consent-plan.test.ts` is byte-identical to the base commit (empty diff against `96c50b349`).
- **M3 closed.** The "No change in this set touches…" sentence is gone from `packages` and `apps`. The panel, the preview text and the assistant now say none "was detected" and send the reader to the diff. A `price` class ("Prices and customer access") covers rate plans, generation buttons, document tax, documents, signatures and customer links. `KIND_EFFECTS` is typed over every `CustomizationPatchKind`, a unit test walks `CUSTOMIZATION_PATCH_KINDS`, and a kind with no entry is listed by name as "effects not checked". Detection now walks changed property paths to any depth (stop at 12). A new permission line says staff roles decide who holds it.
- **M4 closed.** The five service pre-checks and the posting conflict name the first offending member through `memberWhere` (`customization-service.ts:2438-2479`, `:2590-2594`). The create-time link check names its member (`apply/link.ts:142-149`). The CLI, the assistant and the AI repair diagnostics print the member; the CLI and assistant also show a drafted set's effects. The header-reads check still names no member, and the record now says so as a set-level fact, which is accurate.

L1 (carried member is named in the next section), L2 (`entityId` keyed last), L5 and L6 are also fixed.

## Controls

17 entries. Every `original` string occurs exactly once in its file at the tip. Read against the tests they name:

- The two whole-class mutations are replaced. Each of the four detection controls now disables one pattern in `OBSERVED` and is killed by a member whose kind table does not carry that effect (permission: `declareBookingClass`; posting: `declareLineStock`; stage: `declareOpenItem`), or by the stock detail having to come from the diff. These catch a single missed detection, which the old ones did not.
- The refused-member control now also names the PostgreSQL test, whose assertion message matches.
- The consent control sets the limit to 100; the restored pin `consentRevisionPlan(1, 16_001) === null` then fails. Genuine.
- The section-cut, kind-without-entry, unclassified, link, repair-loop and carried-member controls each mutate the line the test depends on.
- Two are narrow but not false: `publish-set-no-effect-claimed` tests the text of one constant, and `publish-set-precheck-names-no-member` tests the `memberWhere` helper, not the six service call sites.

## Shards

- `publish-set.test.ts` moved to shard 119: `combined-business-stock` 240 s + 160 s = 400 s, under 480 s. Shard 132 is back to `builtin-links` alone at 240 s.
- Shards 140-142 are unchanged: one file each, estimated 400 s (lane measured 210, 248 and 259 s this round).

## Critical read of `.github/workflows/ci.yml` (AGENTS.md §5)

The whole edit, from `96c50b349`, is 12 added lines: `140, 141, 142` in the PostgreSQL shard matrix and three steps `if: matrix.shard == N` running `corepack pnpm test:postgres:N`, the same shape as shard 139. No trigger, permission, secret, timeout, `continue-on-error` or runner change. The matching entries exist in `package.json`, `scripts/run-matrix.sh`, `reachability-producers.ts` and the lock-observability pin. It cannot pass a release that should be refused or skip an existing check. Its only effect is three more metered jobs per full run. Clear to queue.

## Follow-ups (none blocking)

- Rows without an id inside a changed array are all treated as added, so every property name under them is reported. Together with the known `operations.permission` line (the record lists it), this is noise that can bury a real line.
- The service wiring of `memberWhere` has no test; only the helper does.
- The screen's "none detected" sentence is a second hard-coded copy in `customize-screen.ts`, not `NO_EFFECT_DETECTED`, so the control does not cover it.
- The assistant appends every effect line to its chat text; a 100-member set makes that very long.
- The `price` class mixes prices, signing and customer access under one label. Split it when PUBLISH-SET-2 binds the panel.
- The AI guidance says "Two to 100" members but the drafter has 8,000 output tokens.
- Replace the lane estimates for shards 119 and 140-142 with hosted medians after the first full run (`builtin-links` measured 289 s under load against its 240 s estimate).
- Still open from round 1 and stated in the record: preview time budget inside the sandbox (L3), resume and step-cache misses (L4), no PostgreSQL schema comparison of 3 sets against 15 steps.

## For PUBLISH-SET-2 (unchanged from round 1)

Store, show and bind the member sections and effects for the approver; approver independent of every author; refuse activation when the member list changed after approval.

## Not checked

- No test, control, typecheck or CI run was executed by me.
- Hosted timings; activation locks for a 100-member storage transition; the web body limit; Node 22.22.2 digests.
- Which effect lines real members get beyond what the new tests assert.
