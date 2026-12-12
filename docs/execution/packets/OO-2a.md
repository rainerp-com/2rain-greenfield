# OO-2a — any open-item type can declare a carry-in for items still open at cut-over (declaration half)

Status: AMENDED (fix round 2 done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48895631242

Tier Critical (money: the open-item binding the kernel will post by). Critical pathspec touched: `test/architecture/engines.manifest.json` only (no migration, no SQL; TRAIN-10, confirm2 item 9). Rung 114 (TRAIN-10; was 110). Built on `packet/ACCT-DOC-CORE` at **`4236596f`** (record base now `73d63f62`, the CORE tip merged in); CORE moved to `73d63f62` (one evidence
manifest) and was merged in (`615de2761`, no rebase; never pushed to CORE). Charter: OPENING-OPEN-ITEMS design read amendment 11 (OO-2a), with 19 and 20 (All); orchestrator
ruling D1 and D7 bind OO-1/OO-3, not this half. Stops: none.

**For a shop owner:** nothing to click yet. A record type you built that is already an invoice or bill with a posting
rule can now be given a "Carry in" action in Customize (and an "Original gross" field). The action is declared and
compiled into the release, but it does nothing until OO-2b: invoking it is refused, nothing is posted, and the in-app
assistant is not offered it (no button, no assistant action) until it can run.

## Claims
1. `openItems[].carryIn {operationId, legacyGrossFieldId?}` (optional v6 key) binds `openItem.carryIn/v1` on capability
   `northstar.openitem:capability.open_item_carry_in`: the type's own item binding (with its posting rule), its ledger,
   document and due date, original gross. No tax block, ever (note §2).
2. Compile refuses by name a carry-in without the type's posting rule: `openItem.carryInWithoutPosting` (control).
3. The carry-in is its own active, person-confirmed (o1, `humanRequired`) operation that reads the item back, on the
   carry-in capability, for one type; a carry-in operation no declaration names is refused.
4. The original gross is its own optional exact-decimal field of the item at its scale, not a role field, and is
   core-written: it leaves every generic create and update and every editor (control).
5. Opt-in: a release without `carryIn` binds and floors exactly as before. A release with it floors the operation
   catalog at reader **110**; a runtime below refuses it by name ("requires version 110 and this runtime supports 109") (control).
6. Customize `declareOpenItemCarryIn {entity, legacyGrossField?}`: after `declareOpenItem` and `declareOpenItemPosting`;
   refused by name before the posting rule and on a second declaration; replays on upgrade (collision on the action).
7. Nothing executes the binding yet: no executor in the product registry (`CAPABILITY_EXECUTOR_FACTORIES`) registers the
   capability, so the gateway refuses a confirmed invocation (`NoSuchRegisteredCapabilityError`) before any executor
   prepares a grant, number or posting (test, control). A carry-in moves no state across a transition.
8. Agent discovery withholds the declared carry-in (operations and reversibility rows) while the operation catalog keeps
   it, so the assistant's pinned catalog has no "Carry in" until OO-2b (`notYetExecutable`, projections.ts) (control).
9. (Round 2) The withholding is a declared marker, `withheldOperations [{operationId, reason: notYetExecutable}]` in agent
   discovery (absent when nothing is withheld); `assertAgentOperationsPlannable` excludes exactly what it names, refuses any
   other reason or a marker on an offered operation, and checks every other operation. A carry-in release activates
   through the composed runtime and through the Customize service (PostgreSQL); the assistant still lacks it (4 controls).

## Decisions (one line each)
- Schema version: stays v6 (an optional key, as ACCT-DOC-CORE did); no language bump (a language version is a one-way door). Next free rung taken: operation reader 110 (main tops at 106, CORE 109).
  **Departure flagged to the orchestrator:** design read amendment 11 says "take the next free schema version at build"; this half does not.
- The carry-in shares the issue's permission and read-back (Customize clones the issue action); a narrower "who may carry in" is OO-2b's if wanted.
- The binding carries the ledger now so OO-2b's adopt (outstanding = current balance) and unapply guard need no new binding version.
- Customize emits the operation (`<type>_action_carry_in`, label "Carry in"); the compiler binds an authored operation, as for issue-with-application, not a synthesized one.
- Amendment 19 (FX): until GL-CLOSE-FX FX-1 lands a carry-in posts in its own currency only; nothing here converts. Amendment 20 (list-bound decision) is ONBOARDING S4 / AIM-7b's.
- The AI drafter does not offer the member yet: dated exception in `DRAFTER_EXCEPTIONS` (since 2026-12-11, owner OO-2b) and its AI-COVERAGE row (review finding 1).
- Attribution: commit `aefbf679`'s Claude-Session trailer names the wrong session (copied); not rewritten (no force-push).

## Controls (`test/evidence/OO-2a.expected-red.json`, 9/9 killed and restored on `b7eea527`)
- `oo-2a-carry-in-without-posting` -> 2; `oo-2a-original-gross-core-written` -> 4 (two kills); `oo-2a-older-reader` -> 5
  (two kills); `oo-2a-carry-in-has-no-executor` -> 7; `oo-2a-carry-in-withheld-from-agent` -> 8 (now also kills the marker
  test: "agent discovery declares no withholding"); round 2 -> 9: `oo-2a-withheld-marker` (marker dropped: "activation
  refuses the carry-in release"), `oo-2a-parity-honours-marker` (skip dropped, same), `oo-2a-withheld-marker-reason`,
  `oo-2a-withheld-marker-not-offered`. Marker dropped by hand also reds both PostgreSQL files with the reviewer's error.

## Gates (fix round 2, on `b7eea527`, Node 22.23.5, unshallowed clone)
- typecheck, eslint (full), prettier (full), `regen-shared` (nothing to regenerate); schema snapshots regenerated
  locally on PostgreSQL: identical (no SQL changed). Rental walkthrough passes under the unchanged 90 s sandbox limit.
- `test:unit` (full): **1563 tests, 1562 pass, 1 fail** — the pre-existing CORE red (`workflow-triggers` "an open-item
  machine admits all nine bound moves"; CORE's to fix). Architecture: `test-reachability` "matrix lock ... bounded
  deadline" reds here identically without this round (sandbox timing).
- PostgreSQL (sandbox recipe): new `open-item-carry-in` 1/1 (45 s, postgres-68, est. 95 s) and
  `open-item-carry-in-customize` 1/1 (86 s, postgres-57, est. 180 s; estimates = local x2.1, re-measure from CI);
  `open-items` 17/17 (55 s), `open-item-issue-apply` 10/10 (92 s). Full CI: pending (rides a train; no PR from this lane).

## Test it yourself
1. `node --import tsx --test test/unit/open-item-carry-in.test.ts` (under a minute): a fee note with a posting rule
   declares "Carry in"; without the rule it is refused `openItem.carryInWithoutPosting`; a runtime at 109 refuses the release.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/OO-2a.expected-red.json`: nine reds, each restored.

## Filed
- OO-2b: dropping `carryIn` (or its original-gross field) in a later release is not refused by `openItemRoleChange`; decide with the executor.
- OO-2b (review finding 4): reader 110 is spent on the declaration, so a 110 binary admits a carry-in release it cannot
  execute (refused at invocation, safe). The executor takes its own operation rung (next free) so an older binary refuses by name.
- OO-2b: un-withhold the carry-in (`notYetExecutable` and its `withheldOperations` marker) when its executor registers.
- OO-2b: the carry-in's review preview and executor must refuse a type whose posting rule is gone at run time (binding read, not re-checked).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OO-2a","base":"73d63f623ec0f7446149c20f854c078036ccd6ad","head":"b7eea527640209818045ea4be916340f0f7049c0","changedPaths":["docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/OO-2a.md","docs/execution/reviews/OO-2a-confirm.md","docs/execution/reviews/OO-2a-review.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/engine-transition-moves.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/index.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/open-item.ts","packages/customization/src/open-item-role.ts","packages/customization/src/patch.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/open-item-capability-executor.ts","test/architecture/engines.manifest.json","test/architecture/repository-hygiene.test.ts","test/evidence/OO-2a.expected-red.json","test/helpers/open-item-carry-in-live.ts","test/helpers/open-item-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/open-item-carry-in-customize.test.ts","test/postgres/open-item-carry-in-install.test.ts","test/unit/customization-upgrade.test.ts","test/unit/open-item-carry-in.test.ts"],"symbols":[{"path":"packages/canonical-model/src/open-item.ts","name":"declaresCarryIn"},{"path":"packages/canonical-model/src/open-item.ts","name":"isOpenItemCarryIn"},{"path":"packages/canonical-model/src/open-item.ts","name":"bindOpenItems"},{"path":"packages/customization/src/open-item-role.ts","name":"applyDeclareOpenItemCarryIn"},{"path":"packages/customization/src/open-item-role.ts","name":"DeclareOpenItemCarryInSchema"},{"path":"packages/compiler/src/projections.ts","name":"notYetExecutable"},{"path":"packages/compiler/src/projections.ts","name":"AGENT_WITHHELD_NOT_YET_EXECUTABLE"},{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"assertAgentOperationsPlannable"}]}
```
