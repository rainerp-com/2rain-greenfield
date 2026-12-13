# TRAIN-10 - integration train: 6 Critical packets integrated over TRAIN-8, PR #278

Status: Integrated run pending after test harness adjustment
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49026741451

Branch `packet/TRAIN-10` cut from `origin/packet/TRAIN-7` `817a998dc` (PR #276). Each member a two-parent `git merge --no-ff` at its
tip, dependency order. Landing order TRAIN-5 -> TRAIN-4 -> TRAIN-6 -> TRAIN-7 -> TRAIN-8 -> TRAIN-10 -> TRAIN-9. Each review, confirm (Fable, MERGE) and orchestrator ruling read on its branch; owner ruling
2026-12-11: a Fable confirm MERGE counts for Critical packets.

## Integration over TRAIN-8

The full run above tested 17dc7288a, whose tree matches e23277088 over 72215e4cc.
Astra passed the final delegation fix at e23277088. The PR and merge queue also run on
the final evidence and record changes. Those checks must pass before acceptance.
TRAIN-8 occupies 0149–0152 and reader 112. Its four migrations replace none of the functions cut below.
Reversal tests use the owner fixture for setup. Production moves require an audit row. The ordinary demo role excludes
AI employee management while the manager retains it. Release changes add the reversal date to the draft,
four selections and the posting role. Page fixtures differ only in release hashes.

The deployment advancement suite exceeded its five-minute per-case watchdog in
runs 49033011404 and 49035888126. The same test also timed out in 49035128069.
Allow ten minutes for each multi-release fixture under the existing 30-minute job
limit. All upgrade, rollback and replay checks and product time limits remain unchanged.

### Corrections from the combined checks

- Astra found permission checks that covered the employee and missed the person requesting a ledger action.
  Migration 0157 routes journal reads and other ledger grants through the same company check.
  Tests deny direct and delegated Close and Reopen, verify no boundary or audit change, then restore
  the permission and check a single audited move. Reject malformed company and employee admin scopes.
- The close test now exercises real due, held and posted reversals. The opening probe uses the
  cutover date. The combined posting fixture sets its test date through the owner helper.
- A composed database job ran 29m07s against its 30-minute limit. Move line rows to the existing
  relation-install job. Both jobs must provide executed-file evidence and no timeout changed.
- Run 49020493529 failed on a comment in the schema snapshot, a stale mutation target and the
  earlier fixtures. Regenerated the schema, retargeted the checks and replayed all eight application
  releases. Tests for the ledger permissions and company scope passed in runs 49023382677 and
  49023387348. The opening probe failed in those runs before the date correction.

### Delegation and approval evidence

Migration 0157 pins the live AI issuance to the approved human and company when the
ledger consumes a Close or Reopen grant. The deferred audit check requires that same
issuance. Ordinary human grants and earlier rows keep the prior checks. Reopen probes
substitute a different person's session at consumption and the same person's other
session in the audit entry. Both refusals leave the date and event count unchanged.
Close shares the guard and has a separate revoked journal-read test.

- PostgreSQL run 49026659825 and both independent mismatch controls in 49026673918 passed.
- Four receipt controls passed in 49026684741. Removing the entire check also broke
  rehearsal, as it should. Added that observed failure to the expected outcomes at
  17f40b17f and reran the receipt control successfully in 49028273439.
- The close date fixture passed 49024505825. Both admin scope controls and the corrected
  close writer control passed 49024501076. All 14 local preflight steps passed at e23277088.

## Packets
| Packet | Tip | Train merge | Integrator items done |
|---|---|---|---|
| ACCT-DOC-CORE | `d1681f95e` | `1e00be9cb` | 0141 -> 0153, rung 109 -> 113, every reference; unit non-passing checked (below) |
| REVERSE-1 | `286cc7462` | `a7b972cb6` | writer + plan re-cut (below); CLOSE-1 trap recorded; date pin and census (Gate fixes) |
| G16-LINKED-READS-S2 | `05ff50567` | `155764279` | rung 109 -> 114; G13 control re-pointed past its second loop |
| OO-2a | `cfcdd30c9` | `49ea48789` | (10) postgres-57 split, limit unchanged; (9) record names engines.manifest Critical |
| OO-1 | `ae9d1015e` | `3c2cb55bd` | re-merges OO-2a's tip here; (7) writer re-cut; (11) trimming decided (below) |
| AI-EMPLOYEE-S1 | `78345fff4` | `bd9564587` | (1) issuance lock; (2) decider-bar test; (3) change-document control; (6) company; 22 controls run |

## Dropped
- FILL-FROM-FILE-1-S1 (`3ca361045`): merged `253549c7e`, reverted `ba26b35e8`. `form-fill.ts` delegates to the composition
  interpreter, reads the component registry and draws markup, and `surface-client.ts` gains markup, outside SurfaceRuntime
  (SURF001, surface-runtime-seam + surface-grammar-conformance); a seam exception is an owner ruling. Its four integrator items
  were built and green (form-fill 15/15) and left with the revert; the branch stays for its lane.

## Ledger writer order (ME-3a -> ACCT-DOC-CORE -> REVERSE-1, then OO-1; binding)
- ACCT-DOC-CORE replaces no ledger function (its 0153 bodies are open_item_post_plan/facts/binding/verify_post, last cut 0083-0103).
- 0154 (REVERSE-1) `ledger_write_entry` = 0146's body (ME-3a dimensions, INV-BOOKS-RECEIVE `ledger_entry_digest`) + REVERSE-1's kind
  `reversal` changes, three-way merged over 0103; `ledger_manual_plan` = 0145's (ME-3a kinds) + the reverse-on read, refusals and
  digest suffix over 0102 (review card = any dimension binding: `cost_link` is set iff one is bound). Review/apply had no other cut.
- 0155 (OO-1) `ledger_write_entry` = 0154's + OO-1's opening rules over 0103: the mirror branch admits `posting`, `reversal` and the
  pre-seal carry-in void; the plain branch refuses `openItem.carryIn` off `opening` and any `reversal`; manual/opening/reversal share
  the control-account rule (only a carry-in reaches a control account). `open_item_verify_post` = CORE's 0153 + OO-1's carry-in change.
- `ledger-dimensions` "TRAIN-10: the merged writer keeps ME-3a, INV-BOOKS-RECEIVE, REVERSE-1 and OO-1": a scheduled reversal of the
  three-kind journal through 0155 keeps every set, swaps every side, is signed by `ledger_entry_digest`; an unscheduled one and an
  opening entry off C refuse. Controls `train10-writer-reversal-obligation`, `train10-writer-opening-date` (OO-1 manifest).
- 20 controls on replaced bodies follow the live definition (expected-red-live-target): 6 ME-3a/TRAIN-7 and 5 REVERSE-1 -> 0155,
  `me3a-preview-digest` -> 0154; ledger-civil-basis-kinds, ledger-control-refusal, g12-mixed take the merged text.
- CLOSE-1 is not on this tree (it rides TRAIN-8). Whichever of TRAIN-8 and TRAIN-10 lands second changes REVERSE-1's
  `test/postgres/ledger-document-post.test.ts:1016` to set `closed_through` through the close setter, never a plain UPDATE.

## Migrations and rungs
- 0153 open_item_issue_apply (ACCT-DOC-CORE), 0154 ledger_scheduled_reversals (REVERSE-1), 0155 open_item_carry_in (OO-1),
  0156 ai_employee_accounts (AI-EMPLOYEE-S1); after TRAIN-8's 0152.
- Rungs: ISSUE_APPLY_OPERATION_READER 109 -> 113, HEADER_READ_OPERATION_READER 109 -> 114, CARRY_IN_OPERATION_READER 110 -> 115.

## Shared files (mechanical)
- Lists unioned train side first, then `regen-shared`; tenant manifest tables unioned; release, lineage and three definition digests re-derived.
- OO-2a's activation test moved to `open-item-carry-in-install.test.ts` (add/add with OO-1's kernel test); OO-1's binding-version
  bridge gave way to OO-2a's declared marker (round 2), `oo-1-plannable-bridge` retargets the marker skip.
- Shards (limit unchanged): 64 928 s -> 388, 57 750 s -> 390; new 86 g16-linked-reads-s2 + open-item-issue-apply (390), 87
  open-item-carry-in + its Customize test (360); ai-employee -> 76 (470), open-item-carry-in-install -> 77 (435). 85 reserved for TRAIN-9; aggregate and matrix pins name 86-87.
- `db/schema.snapshot.json` regenerated with C collation over 0001-0156; fresh-tenant replay snapshot regenerates identical.

## Gate fixes from CI (semantics unchanged)
- REVERSE-1 (0154) broke the ledger date pin: text dates now go through `ledger_civil_date`, the closed check reads `IS NULL OR >`,
  the UTC two-day prefilter of the business-day loop is gone (the due query compares each company's own day); 0154 classified as a
  state writer (it re-declares 0102's definer); reversibility census 218 -> 219 (its reverse-on field). Controls keep their mutations.
- OO-2a's two carry-in language kinds got their coverage decision; `oo-1-plannable-bridge` scoped to OO-1's test (same skip as OO-2a's).
- SECTION-BLOCKS goldens carry the re-derived release hash; ai-change-document-guard, ai-requester-is-the-person and
  me3a-void-members declare the TRAIN-10 subtests their mutations also red (GitHub control runs).

## Gates (local, sandbox recipe)
- typecheck, eslint, prettier (changed files) green; regen-shared --check, renumber --check, expected-red validate green;
  check:language-coverage passes; schema snapshot (C) and fresh-tenant replay as above.
- test:unit 1884/1884 at `75f0815d5` (ACCT-DOC-CORE's 15 -> 21 non-passing was environmental: none on the train; the first run's one
  red, customization-board, passes alone 18/18). test:architecture: only the sandbox matrix-lock/lease tests red (as TRAIN-7).
- PostgreSQL (sandbox recipe): ledger-document-post 23, ledger-cost-objects 8, ledger-journal-core 41, ledger-dimensions 13,
  stock-books-receive 23, stock-accounting-rails 18, stock-ledger-gates 7, open-item-posting 9, migrations 10 (C), open-item-issue-apply
  20, open-item-carry-in 11, -install 1, -customize 1, g16-linked-reads-s2 13, document-stock-issue 10, ledger-posting-coverage 17, ai-employee 11.
- expected-red: 34 non-PostgreSQL controls reproduced locally (`75f0815d5`); 151 PostgreSQL controls (every member's, every retargeted
  one, every ledger-dimensions one) on GitHub evidence runs at `75f0815d5`: 148 as declared, 3 re-declared and green at `91c7fa86a` (run 48899923162).
- Full CI 48895631242 at `91c7fa86a`: success (112 green, 2 skipped); earlier full runs red/cancelled on the fixes above. Before the TRAIN-8 join.

## Decisions
- OO-1 (11): trimming stays `btrim` of spaces. Changing it is a semantic change to OO-1's number rule; no caller reaches the carry-in
  yet (withheld until OO-2b), so OO-2b's input cleaning strips tabs and non-breaking spaces before the call (filed there).
- AI (6): a request naming no company (tenant-shared record) stays gateway-bound, as the write guard's empty-company rule.
- Never enqueued; main not pushed; no force push.
