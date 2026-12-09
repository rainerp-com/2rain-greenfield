# SIGN-SLOT-CUSTOMIZE-S1 — An owner can change a signature slot's consent wording and retire a slot, and no publish or Roll back ever brings a consent number back with new words
Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48209836185
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48242220819
Tier Critical (signatures; the publish and Roll back guard in `customization-service.ts`). No §4 Critical path touched, no migration, no stop taken.
Stacked on `packet/SIGN-SLOT-CUSTOMIZE-DESIGN` at `4fa861096` (itself on X14-SIGN-4A1, not on main). Commits: `9e8e58c18` note (all 11 confirm amendments), `7d2d12842` pinning tests, `2e54f6f24` code, `c95ab2779` PG test moved to the relation-install suite. No PR; main not merged.

## Claims
1. Publish (candidate compile, and again at activation, Customize or staff decision — edge 5, fix round 1) and Roll back run one function, `signatureLineageRefusal`: a slot is never deleted (L4, C4/R1), its consent ID never changes (L2, C2), its revision never goes down (L3, C3/R2), a published revision keeps its words (L1, C1).
2. The revert after a failed activation and the boot-time rollback stay unguarded on purpose (K4); S2's stored floor, C12 and S3's record section fence them.
3. A consent belongs to one slot only (L5, C5).
4. `amendSignatureConsent` keeps the consent ID and refuses in the note's order: missing (C18), retired (C8), stale `fromRevision` (C6), not higher (C19), jump over 1,000 (C17), unchanged (C7).
5. `retireSignatureSlot` never removes the slot; a sign link left on a retired slot is refused (C9); the link form never offers a retired slot.
6. A retired slot is exempt from the active-only rules; retiring the record type, template or signer link under an active slot asks for the slot (C15, C14, C16).
7. Only an active slot holds a name, compared by slug (C11, K8).
8. The approver reads the full consent text on add, both wordings on amend, and a retire sentence naming the links.
9. A release with a retired slot needs reader rung 105 (`RETIRED_SIGNATURE_SURFACE_READER`); one without keeps its bytes and rung.

## Decisions
- Activation also runs the guard (live to candidate), beside `assertOpenItemRolesKept` (now one `assertActivationLineageKept`); through Customize no reachable state tells it apart from the candidate check; the staff path (edge 5) has control `sign-slot-staff-activation`.
- On Roll back, L1 and L2 (unreachable through guarded edges) use the publish sentences C1/C2; R1/R2 cover L4/L3.
- C18 with no field at that ID says "There is no such signature slot to change." (no label exists to name). Retiring an already retired slot: "The signature slot “…” is already retired."
- New apply code `CUSTOMIZE_SIGNATURE_CONFLICT` (final, not repairable by the drafter); service code `CUSTOMIZE_SIGNATURE_SLOT_KEPT`.
- K11 step-up (written into the note): C7 lets through an amend whose previous member raised the same slot to the same words at its `fromRevision`; a change set is one release, so intermediate revisions are never published.
- The add arm refuses `lifecycle`; only `retireSignatureSlot` writes it. Files fields do not get the key (A11). Removing the last customer link deletes `customerLinks` (the package lists it only when non-empty).
- Rung 98 as provisional in the note (86-97 reserved); the two patch kinds need no operation-family rung (they change no release-reader constant).
- The PG test measured 341 s (run 47697090922, shard 52); no budgeted shard has room under 480 s, so it runs in `postgres-composed-relation-install` (outside the budget; its only other member is `composed-application-relation-install.test.ts`, N5 corrected; that job took 6.5 min of its 30).

## Controls (test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json, 12)
sign-slot-rollback (guard dropped → R1/R2 rollback accepted) · sign-slot-revert-unguarded (guard added to revert → revert refused) — PG, `test/postgres/signature-slot-rollback.test.ts`.
sign-slot-publish-edge · -consent-rises (L3) · -never-deleted (L4) · -consent-id-fixed (L2) · -consent-owner (L5) · -amend-stale (C6) · -amend-summary · -add-summary · -retired-no-link (C9, compiler half) · -retired-exempt — unit, `test/unit/signature-slot-customize.test.ts`.
Local: the 10 unit controls reproduced and restored (`check-expected-red.sh --run`). CI (evidence.yml mode controls): the 10 unit controls and sign-slot-revert-unguarded killed with the declared reason and restored green at 2e54f6f24, run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47697093886 (sign-slot-rollback timed out there with no output; it reproduces locally in 4 min); both PG controls killed and restored green at c95ab2779, run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47702481190. The unit test file and all targets are unchanged since 2e54f6f24.

## Gates
- Local: tsc, eslint, prettier clean; unit suite green except two environment-only tests (Node 22.23.5 vs pinned 22.22.2; an expected-red self-check on an uncommitted tree); compiler suite (same Node pin only); architecture; `check:app-release`; `signature-slot-rollback.test.ts` green.
- Full CI green at c95ab2779: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47702478761 (also green at 2e54f6f24, run 47697090922). Schema snapshots unchanged (no migration); `scripts/check-records.sh` run.

## Test it yourself (about ten minutes, `pnpm dev`)
1. In Customize add a record type *Hire docket* with a *Guarantor* link to Party, a PDF template, and a signature slot (`addDocumentField` type signature, consent revision 1, through `pnpm customize draft slot.json`; the form is S3). Approve and activate it.
2. Write `amend.json` with the §3.2 patch (`amendSignatureConsent`, your slot's `fieldId`, `fromRevision` 1, `revision` 2, new text) and run `pnpm customize draft amend.json`.
3. The review page says *Changes the consent of the signature slot … from revision 1 to revision 2. Signatures already given keep revision 1.* followed by both wordings. Approve, then Activate.
4. Click **Roll back the latest change**: it is refused with *Rolling back would return “…” to revision 1 after revision 2 was published; use Change consent wording …*. The live release stays.
5. Draft the same amend file again: *The consent of “…” changed while this form was open (it is now revision 2) …*.
6. Draft `retireSignatureSlot` for the slot (with its sign link in `retireCustomerLinks` if you added one): the review says *Retires the signature slot …*. Activate, then Roll back: allowed, the slot is active again.

## Fix round 1 (review FIX, `docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-S1-review.md`)
Commits: `ee661ef0b` pinning tests (F2, F3 red on the old code), `e4e5564f0` code + note + controls, `baddca3b0`/`77dae7dcc` PG test as pilot grants, `70a9efcb8` regex-escaped R1/R2 reasons.
- F1 guarded (not argued): `staff-decisions.ts` runs `assertActivationLineageKept` (open-item roles + lineage, live → target) when it records each staff approval and in `activateDecisionAttempt` before `kernel.activate` (now the only path `runDecisionVerifier` takes). Note 4.1 has edge 5; claim 1 names it. Customize `approve` refuses a stale parent (`CUSTOMIZE_DRAFT_STALE`) but other preparation writers exist. Test: `signature-slot-rollback.test.ts` approves a candidate at revision 3, publishes revision 4 with other words, then activates the stale attempt on the verifier login (pilot grant set) → `CUSTOMIZE_SIGNATURE_SLOT_KEPT`, live unchanged. Control `sign-slot-staff-activation`. Limit: the stale approval's fence is also behind live, so with the guard dropped the kernel refuses it differently; a fence-current stale preparation is not buildable through public services.
- F2: C7's continuation sees only earlier members of the same change set (`changeSetBefore`, apply.ts and both upgrade-replay calls). Test `sign-slot-nothing-to-save` (chain 1→2, then unchanged 2→3 refused at patchIndex 1; the same members in one change set apply). Control `sign-slot-nothing-to-save`.
- F3: the amend summary adds "Revision N is titled …; revision M is titled …." and "Revision N is in en-CA; revision M is in en-US." when they differ. Test/control `sign-slot-amend-title-locale`.
- N1: control `sign-slot-words-kept` (L1/C1). N3: R1/R2 have their own assertion messages; `sign-slot-rollback` kills at R1, new `sign-slot-rollback-r2` skips only L3 and kills at R2. N5: the decision line above corrected.
- N2, N4, N6: owed (below). M1, M2: merge conditions (below).
- Controls (19): CI evidence.yml mode controls — staff-activation, nothing-to-save, amend-title-locale, words-kept, revert-unguarded killed and restored at 77dae7dcc, run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47711897461; rollback and rollback-r2 at 70a9efcb8, run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47714083448. Local: the 3 new unit controls reproduced. PG test green alone: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47710944832.
- Gates: tsc, eslint, prettier clean; unit suite green; compiler suite green except two environment-only tests (Node pin; a commit missing from the clone); architecture's ephemeral-PostgreSQL tests need Docker, absent here; full CI green at 70a9efcb8 (line 3).

## Integration
- Merge: `origin/main` (after #215, then #216) merged into the packet branch: `fa31bc133` (after #215; rung 98->103, migration refs 0128->0130, M1 hard gate in Owed) and `57e454e67` (after #216, CI-QUALITY-SPLIT plus the secret-scan false-positive fix).
- Conflicts: none in the #216 merge (clean `--no-ff`); nothing of S1's was re-applied. `node scripts/renumber-rungs.mjs --base origin/main --check`: every new rung already follows origin/main (rung 103 holds).
- Local at `57e454e67`: typecheck, eslint, prettier clean; `test:unit` 1273/1273 (full clone). Architecture and PostgreSQL suites not run locally (no Docker).
- CI tier full: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48121499525 (green). Controls (evidence.yml, ref `57e454e67`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48121506210 (green).
- Re-merge (after #216, #218, #220, #221): `origin/main` merged at `bcbc60e6a`; rung 103 -> 105 (`RETIRED_SIGNATURE_SURFACE_READER`, via `scripts/renumber-rungs.mjs --base origin/main`). Only conflict: the `package.json` `test:unit` list (both entries kept). No migration, no schema snapshot change, no CLASSIFIED change.
- Re-merge (after #222): `origin/main` merged at `3de12ace2` (merge commit `e1170febf`); no conflicts left, no rung, migration or count change. Full CI green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48216452502
- Re-merge (after #223-era main `37f50ee37`): merge commit `a49ff7430`; only conflict the `package.json` test:unit list (both kept). No rung, migration or count change. Full CI green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48242220819
- CI tier full at `bcbc60e6a`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48209836185 (green; an earlier run 48202893762 timed out in the composed-advancement job under runner load and was not repeated). Controls (evidence.yml): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48206596270 (green).
- M1 stands: S2 must land before any tenant.

## Merge conditions
- M1: S1 must not reach a tenant before S2 (stored floor + C12 for any locale): a failed activation, revert and re-amend in another locale stores two wordings under one consent ID and revision.
- M2: rung 105 renumber (`scripts/renumber-rungs.mjs`) or filling 89-97 is a hard merge step; otherwise the runtime's maximum reader rung admits surfaces it cannot read.

## Owed
- HARD GATE (M1): S2 (stored floor + C12 any locale) before any tenant. S1 must not reach a tenant before S2.
- Lands after X14-SIGN-4A1 merges (renumber rung 105 with `scripts/renumber-rungs.mjs` at merge if taken).
- S2 (migration: floor, counts, C12, C13/C13g, SQL retired fence), S3 (forms, record section, revert fence half of sign-slot-rollback), S4 (drafter; deletes the two dated `DRAFTER_EXCEPTIONS`).
- Boot-time rollback (edge 4) has no test: an operator setting, fenced by S2/S3.
- N2: no control for the Customize activation guard, the targets filter (targets.ts), C8, C11, the two rung 105 gates. N4: rung 105 has no runtime reader of lifecycle until S2's SQL fence (C9 at compile is S1's only fence). N6: local `test:postgres` omits the composed suites.

The claim covers the last executable commit; later commits are this record only. The fix round 1 commits carry no `Packet:` trailer, so `check-records.sh` reports RECORD_CLAIM_RANGE_UNOWNED for head `70a9efcb8` (build mode, report-only; pushed commits are not rewritten).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SIGN-SLOT-CUSTOMIZE-S1", "base": "4588d471175cd6ef401f51ad62a2ecc0edba4841", "head": "fa31bc1330e8901a91af3e66001872b493a80d99", "changedPaths": ["apps/api/src/staff-decisions.ts", "docs/design-notes/SIGN-SLOT-CUSTOMIZE.md", "docs/execution/packets/SIGN-SLOT-CUSTOMIZE-DESIGN.md", "docs/execution/packets/SIGN-SLOT-CUSTOMIZE-S1.md", "docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-S1-confirm.md", "docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-S1-review.md", "docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-design-confirm.md", "docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-design-read.md", "package.json", "packages/canonical-model/src/documents.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/document.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/candidate.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SIGN-SLOT-CUSTOMIZE-S1.json", "test/helpers/reachability-producers.ts", "test/postgres/signature-slot-rollback.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/signature-slot-admission.test.ts", "test/unit/signature-slot-customize.test.ts"], "symbols": [{"path": "packages/customization/src/upgrade-diagnostics.ts", "name": "signatureLineageRefusal"}, {"path": "packages/customization/src/apply/document.ts", "name": "amendSignatureConsent"}, {"path": "packages/customization/src/apply/document.ts", "name": "retireSignatureSlot"}, {"path": "packages/postgres-provider/src/customization-service.ts", "name": "assertSignatureLineageKept"}, {"path": "apps/api/src/staff-decisions.ts", "name": "activateDecisionAttempt"}, {"path": "packages/postgres-provider/src/customization-service.ts", "name": "assertActivationLineageKept"}]}
```
