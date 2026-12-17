# BUILDER-SUPPLIER-REVIEW-PATH-1 — reopening a saved supplier settlement for review

The goal: the author reopens their own supplier settlement proposal, saved through
another channel, sees the same values in Customize, and submits exactly that
proposal for independent review.

- **Baseline:** `origin/codex/settlement-precondition` at `4ef08b558`, fetched and
  confirmed. The current plan there was read.
- **Scope:** this is a static reading of the code only. No code, tests or checks
  ran.
- **Line numbers:** all are at the baseline.

## Finding

Nearly all of this path exists already for the customer credit refund. The
supplier settlement goes through `staffFieldPreview` instead, which has two of
the three pieces it needs:

1. **No reopen.** `staffFieldPreview` never reads a saved proposal to fill the
   form.
2. **No confirmation.** Its submit (`staff-field-preview.ts:642`) calls
   `prepareStaffReview(patchId, context, generation)` without one.
3. **Save already works across channels.** No change is needed.

Because of the second point, an AI-channel supplier settlement is refused today.
The step that checks the author owns the patch (`customization-service.ts`
~2812) accepts a patch with no confirmation only if it was saved in Customize
(`channel='visualBuilder'`). A patch saved through AI (`conversationalAi`) is
accepted only with a confirmation (~2828).

The submit path catches only `CUSTOMIZE_DRAFT_STALE`, so this refusal
(`CUSTOMIZE_CHANGE_NOT_FOUND`) comes back as an error.

**Where a proposal from the other channel comes from:** the guided AI drafter
saves refunds only (`customization-service.ts` ~1780–1810). A supplier settlement
saved through AI can come only from the unguided `draftPatchFromRequest` path,
which is one of the frozen AI exceptions in the plan. No new AI path is needed
or proposed.

## Existing hooks to reuse

| Purpose | Hook | Location |
| --- | --- | --- |
| Rebuild the proposal from the author's choices | `draftSupplierSettlement(authored, label, StaffPayableChoice)` | `packages/customization/src/linked-document-draft.ts:1709` |
| Replay a saved patch against its parent | `matchesLinkedDocument`, supplier branch | `linked-document-draft.ts:1848–1875`; called at `customization-service.ts:2890` |
| Query that lists this author's saved proposals on the active parent | BUILDER-SHARED-REOPEN-1 | `staff-refund-draft.ts:105–135` |
| Check the stored payload digest, then prefill choices only | BUILDER-SHARED-REOPEN-1 | `staff-refund-draft.ts:154–190` |
| Signed save, reusing an identical saved patch | `draftStaffPreview`, which looks up `parent_revision_id` + `payload_digest` and ignores the channel | `customization-service.ts:2234`, `2493–2509` |
| Review token signed over the saved patch ID | `northstar.staff-field-review/v1` | `staff-field-preview.ts:586–595` |
| Single-use confirmation | `verified` WeakMap (module-private) and `consumeStaffConfirmation` | `staff-refund-draft.ts:30–55` |
| Confirmation issued only after the review token is verified | BUILDER-SHARED-REVIEW-1 | `staff-refund-draft.ts:245–270` |
| Admit the confirmed AI-channel patch | `prepareStaffReview(..., confirmed)` | `customization-service.ts:2771`, `2792–2796`, `2828` |
| Stored bytes must match the confirmed change exactly | Re-record, re-pin, compare canonical bytes and digest | `customization-service.ts:2853–2880` |

## Smallest steps

Each step needs its own charter, because each changes production code.

1. **Extract the saved choices (pure, in `packages/customization`).** Add
   `savedSupplierSettlement(authored, patch)`. It returns `{label, target, prefix,
   paymentLabel, paymentPrefix, applicationLabel}` only when the supplier branch
   of `matchesLinkedDocument` rebuilds the patch exactly.
   - Refactor that branch so its boolean is `savedSupplierSettlement(...) !==
     undefined`. This is the same shape as `matchesCustomerCreditRefund` and
     `savedCustomerCreditRefund` (`customer-credit-refund.ts:581–585`).
   - The patch's shape and the replay rule do not change.
2. **Reopen (`staffFieldPreview`, supplier settlement only).**
   - **When:** the Builder is opened on a supplier settlement target the actor
     can read, with no choices submitted yet.
   - **Rows:** read the author's saved rows with the existing reopen query: same
     author, `changeSet`, channel in (`visualBuilder`, `conversationalAi`),
     parent is the active release, and the patch is not live yet.
   - **Filter:** skip any row whose digest doesn't match or that the extractor
     doesn't accept.
   - **Return:** the extracted choices only. No terms, token or patch ID.

   The ordinary preview then rebuilds the change from those choices, so Customize
   shows the same values.
3. **Save (no code change).** The signed save calls `draftStaffPreview`. It
   finds the AI-channel patch by `payload_digest` and returns it with
   `reused: true`, and the review token is signed over that patch ID.
4. **Confirm.** Inside `staff-refund-draft.ts`, extract lines 258–268 as they
   are into one exported helper: `submitConfirmed(submit, patchId, actor,
   generation, change)`. It freezes `{patchId, change}`, adds it to the private
   WeakMap, awaits `submit(..., proof)` and deletes the entry in `finally`.
   - **Callers:** the refund submit and the field submit at
     `staff-field-preview.ts:642`.
   - **When:** only after each caller's own `timingSafeEqual` review-signature
     check passes.
   - **No second issuer:** the WeakMap stays private.

## Gates that must stay as they are

- **Signed-in staff only:** `isStaffRequest` is required, and the actor comes
  only from the issued request view. The confirmation is bound to that exact
  context object (`binding.actor === actor`).
- **Same generation:** pointer, release, fence and policy epoch must all match.
  The supplier settlement always carries `policyEpoch`
  (`staff-field-preview.ts:558–567`). The confirmable branch refuses without one
  (~2827).
- **Single use:** the confirmation is consumed before the first await and also
  deleted in `finally`. A replay finds no entry.
- **Same author and patch:** the ownership check requires the same author, a
  patch from Customize or AI, no other patch on the same candidate release, and
  no pending upgrade. `confirmed.patchId` must equal `patchId`.
- **Re-checked under the release lock:**
  - the generation still matches (`matchesStaffPreview`);
  - the parent is the active revision;
  - the stored bytes and digest equal the confirmed change, re-pinned;
  - `matchesLinkedDocument` replays the patch;
  - there are storage elements.
- **Live read and author grant:** `previewEligibility` must pass on every query
  of the target, and `checkStaffAuthor` runs at the policy epoch.
- **Independent review:** submitting only prepares a review. Approval stays a
  separate passkey decision by a different person, and activation is unchanged.
- **Unchanged:** the patch keeps its original channel. No new route, permission,
  grant or patch kind.

## Restrictions for the implementation

- **No new issuer:** don't export the WeakMap or any way to mint a confirmation
  outside `submitConfirmed`.
- **Supplier settlement only:** don't confirm on save, and don't apply this to
  field, charge, chain, receipt or document targets. Their flows are unchanged.
- **Untrusted values stay untrusted:** never trust the saved payload beyond the
  prefill, and never return its patch ID or terms on reopen.
- **No new AI work:** the AI drafter doesn't change. No UI work is required; the
  existing payable form renders the choices.

## Testable steps

1. **Unit test, extractor:**
   - `draftSupplierSettlement`, prepared for recording, round-trips to the same
     label and choice.
   - Changing a prefix, an extra element or another author's namespace returns
     `undefined`.
   - The existing `matchesLinkedDocument` fixtures still pass.
2. **Regression first (PostgreSQL), today's refusal:**
   - Seed a supplier settlement on the AI channel for the signed-in author. In
     the fixture this uses the service's `draft(patch, 'conversationalAi')` with
     the output of `draftSupplierSettlement`.
   - Save through the field path. It reuses the same patch ID.
   - Submit. It is refused (`CUSTOMIZE_CHANGE_NOT_FOUND`), and no preparation
     exists.
3. **After steps 1, 2 and 4, on the same fixture:**
   - A plain Builder visit fills in the seeded choices.
   - The preview shows the same values.
   - The save is `reused` with the seeded patch ID.
   - The submit is `submitted`, and `staff_review_patch_id` equals the seeded
     ID.
   - A different reviewer sees the expected terms.
4. **Negative cases:**
   - Another author's AI-channel patch is neither filled in nor submittable.
   - Changed choices save a new patch from Customize instead of reusing.
   - Replaying the same review token after a submit is consumed or stale.
   - A release or policy-epoch change before submit is stale.
   - A tampered stored payload, where the digest still matches but the replay
     fails, is refused.
   - The customer refund reopen and submit tests are unchanged.
