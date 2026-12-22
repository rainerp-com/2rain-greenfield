# CROSS-RECORD-RULES-DESIGN — a move that waits for other records, a stage some roles do not see, a field shown by a condition

Status: AMENDED
Design only, no product code · tier: none (docs) · Critical paths touched: none · stops: none.
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48463529477

- Design: [`docs/design-notes/CROSS-RECORD-RULES.md`](../../design-notes/CROSS-RECORD-RULES.md). Base `origin/main` `506750fd6`; branch `packet/CROSS-RECORD-RULES-DESIGN`. Every citation re-read on that tip.
- Gaps from `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` (branch `packet/WALKTHROUGH-REAUDIT-1`) and the owner ruling of 2026-12-10: close them as generic Customize blocks, each with a screen form and an AI drafter entry.

## Claims (design)
1. (a) `guardMove` {entity, action, requires: linkedIn | everyIn | noneIn | ownIn, message?} compiles to one X3 `formulaRules` guard; `linkedIn` runs on today's runtime (rung 17), `everyIn`/`noneIn` need a G13 aggregate filter on the child's state (slice 2, one rung). "Parts unissued" stays PARTS-FROM-STOCK's `settledOn`, offered on the same form.
2. (a) The refusal names the blocking record only when the person may read it (grant, company, not a hidden stage); otherwise no name and no count.
3. (b) `hideStages` {entity, states, fromRoles} → release key `stateReadExclusions`; union of roles (the `narrowPermission` rule); hidden = not found everywhere. Enforced at the existing, unsupplied `QueryPolicyNarrowingGateway.narrow()` plus the seven paths that bypass it today (§3.3), with a read census test and a mandatory reader rung.
4. (c) `showFieldWhen` {entity, fields, when (own fields), enforce}: display always (UI); `enforce` (default) adds a write rule every writer passes; display-only is stated as UI-only on the preview and tested as accepted by the server. Never a secret.
5. (c) "Hide Location with one yard" is `hideWhenOneChoice` on a link: hidden on screen, filled on the server at create.

## Controls declared (silent-harm only)
C-a1 guard binds · C-a2 crossed company never named · C-a3 title only to a reader · C-a4 children FOR SHARE · C-b1 every read path (table-driven) · C-b2 union · C-b3 rung · C-b4 write on a hidden row is not-found · C-b5 read census · C-c1 enforced write refused · C-c2 one-choice fill is live, visible, same company.

## Slices
S1 `guardMove` linkedIn + form + drafter + naming · S2 everyIn/noneIn + parts choice (after PARTS-FROM-STOCK slice 2 for that choice) · S3 stage narrowing runtime (Critical by nature) · S4 `hideStages` member + form + drafter · S5 `showFieldWhen` · S6 `hideWhenOneChoice`. Each has a "Test it yourself" in note §7.

## Decisions
- One guard kind (X3 Q6) reused; no new runtime concept for (a).
- The row predicate goes in the existing narrowing hook; its fail-closed branches key on a contributed narrowing, not on the hook's presence.
- Hiding a field is presentation plus an optional write rule, never a read restriction.
- X3 note cites migration 0084 for evidence; main has `0087_transition_guard_evidence.sql` (filed here, note not edited).

## Owner questions
Eight, each with a recommended answer (note §10): Q1 one hop only · Q2 zero children passes, an empty link refuses (A9) · Q3 may move into a hidden stage · Q4 declared tenant-wide, excluded roles per company (A1) · Q5 customer links unchanged · Q6 keep hidden values · Q7 read S3 right after it lands, S4 waits for it · Q8 withhold record-page totals, list totals over visible rows.

## Amendments
Design read `docs/execution/reviews/CROSS-RECORD-RULES-design-read.md`: BUILD WITH AMENDMENTS; orchestrator ruling folds all, owner takes the reader's answers. The read numbers A1-A14; A15 = its housekeeping item. `I:` citations re-based on `origin/main` `1875077fb` (+6).

| A# | Note section |
| --- | --- |
| A1 union per company | §3.1, §3.2, §3.3, C-b2, Q4 |
| A2 fail closed on the release | §3.3, C-b7 |
| A3 presence-keyed aggregate read | §3.3, §2.6 |
| A4 missing read paths a-m | §1.2, §3.3 table, C-b1, §9 |
| A5 census scope, Critical path | §3.3, §3.4, §8 |
| A6 slice 3b, lines | §3.3, §7 |
| A7 residuals | §2.5, §9, §7 S4 |
| A8 readability before LIMIT | §2.5, C-a3 |
| A9 empty link | §2.4, §2.5, Q2 |
| A10 customer-decision moves | §2.3 |
| A11 children locks, lock order | §2.6, C-a4, §7 S2 |
| A12 hidden children still block | §2.6, §3.3, C-a6 |
| A13 enforce per writer | §4.2, C-c1 |
| A14 default fields, both blocks, client drop | §4.2 |
| A15 housekeeping (line re-base, LIST-SEARCH-1) | header, §1.1, §1.2 |

## Gates
Docs-only: `scripts/check-records.sh`. CI covers the rest on push.

## Test it yourself
Read note §0 (plain language), §3.3 (every read path) and §9 (one-way doors).
