# SIGN-SLOT-CUSTOMIZE-S1 — An owner can change a signature slot's consent wording and retire a slot, and no publish or Roll back ever brings a consent number back with new words
Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47702478761

Tier Critical (signatures; the publish and Roll back guard in `customization-service.ts`). No §4 Critical path touched, no migration, no stop taken.
Stacked on `packet/SIGN-SLOT-CUSTOMIZE-DESIGN` at `4fa861096` (itself on X14-SIGN-4A1, not on main). Commits: `9e8e58c18` note (all 11 confirm amendments), `7d2d12842` pinning tests, `2e54f6f24` code, `c95ab2779` PG test moved to the relation-install suite. No PR; main not merged.

## Claims
1. Publish (candidate compile, and again at activation) and Roll back run one function, `signatureLineageRefusal`: a slot is never deleted (L4, C4/R1), its consent ID never changes (L2, C2), its revision never goes down (L3, C3/R2), a published revision keeps its words (L1, C1).
2. The revert after a failed activation and the boot-time rollback stay unguarded on purpose (K4); S2's stored floor, C12 and S3's record section fence them.
3. A consent belongs to one slot only (L5, C5).
4. `amendSignatureConsent` keeps the consent ID and refuses in the note's order: missing (C18), retired (C8), stale `fromRevision` (C6), not higher (C19), jump over 1,000 (C17), unchanged (C7).
5. `retireSignatureSlot` never removes the slot; a sign link left on a retired slot is refused (C9); the link form never offers a retired slot.
6. A retired slot is exempt from the active-only rules; retiring the record type, template or signer link under an active slot asks for the slot (C15, C14, C16).
7. Only an active slot holds a name, compared by slug (C11, K8).
8. The approver reads the full consent text on add, both wordings on amend, and a retire sentence naming the links.
9. A release with a retired slot needs reader rung 98 (`RETIRED_SIGNATURE_SURFACE_READER`); one without keeps its bytes and rung.

## Decisions
- Activation also runs the guard (live to candidate), beside `assertOpenItemRolesKept`; no reachable state tells it apart from the candidate check, so it has no control of its own.
- On Roll back, L1 and L2 (unreachable through guarded edges) use the publish sentences C1/C2; R1/R2 cover L4/L3.
- C18 with no field at that ID says "There is no such signature slot to change." (no label exists to name). Retiring an already retired slot: "The signature slot “…” is already retired."
- New apply code `CUSTOMIZE_SIGNATURE_CONFLICT` (final, not repairable by the drafter); service code `CUSTOMIZE_SIGNATURE_SLOT_KEPT`.
- K11 step-up (written into the note): C7 lets through an amend whose previous member raised the same slot to the same words at its `fromRevision`; a change set is one release, so intermediate revisions are never published.
- The add arm refuses `lifecycle`; only `retireSignatureSlot` writes it. Files fields do not get the key (A11). Removing the last customer link deletes `customerLinks` (the package lists it only when non-empty).
- Rung 98 as provisional in the note (86-97 reserved); the two patch kinds need no operation-family rung (they change no release-reader constant).
- The PG test measured 341 s (run 47697090922, shard 52); no budgeted shard has room under 480 s, so it runs in `postgres-composed-relation-install` (outside the budget, like open-item-role-kept; that job took 6.5 min of its 30).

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

## Owed
- Lands after X14-SIGN-4A1 merges (renumber rung 98 with `scripts/renumber-rungs.mjs` at merge if taken).
- S2 (migration: floor, counts, C12, C13/C13g, SQL retired fence), S3 (forms, record section, revert fence half of sign-slot-rollback), S4 (drafter; deletes the two dated `DRAFTER_EXCEPTIONS`).
- Boot-time rollback (edge 4) has no test: an operator setting, fenced by S2/S3.

The claim covers the last executable commit; later commits are this record only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1", "packet":"SIGN-SLOT-CUSTOMIZE-S1", "base":"4fa86109602a43dc15c3bfe107e314aec1fc0965", "head":"c95ab277914910459d509fedcbf56b52d80e1563", "changedPaths":["docs/design-notes/SIGN-SLOT-CUSTOMIZE.md", "package.json", "packages/canonical-model/src/documents.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/document.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/candidate.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SIGN-SLOT-CUSTOMIZE-S1.json", "test/helpers/reachability-producers.ts", "test/postgres/signature-slot-rollback.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/signature-slot-admission.test.ts", "test/unit/signature-slot-customize.test.ts"],"symbols":[{"path":"packages/customization/src/upgrade-diagnostics.ts", "name":"signatureLineageRefusal"},{"path":"packages/customization/src/apply/document.ts", "name":"amendSignatureConsent"},{"path":"packages/customization/src/apply/document.ts", "name":"retireSignatureSlot"},{"path":"packages/postgres-provider/src/customization-service.ts", "name":"assertSignatureLineageKept"}]}
```
