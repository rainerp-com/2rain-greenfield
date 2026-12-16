# OPEN-ITEM-APPLY-AT-ISSUE-1 — issue a target already settled by a posted source

Design proposal only. Baseline: `origin/main` 3222d12b1. No runtime,
schema, grant or authoring change is made by this packet.

## 1. The gap

`staff-refund-settlement.ts` (`settleRefund`) proves today's signed-in path:
the refund is issued and posted by its own confirmed issue (Dr receivable /
Cr cash), and **later**, by a second confirmation, the customer's receipt is
applied to it. Between the two commits the books show cash paid out to a
customer who still holds the full credit. A failed or abandoned second step
leaves it that way.

`openItem.issueApply/v1` (migration 0153, `open-item.ts`
`ISSUE_APPLY_BINDING_VERSION`, executor `#issueApply`) is atomic, but only
in one direction: it **issues the credit-side source** and applies its whole
total to an existing target. Its commit-time check
`north_star_internal.open_item_verify_legs` is hard-wired to that direction:
- the issued record is the application's source (`a.source = issue.recordId`);
- the total is read from the source's total field;
- it requires `issue.input.recordId = leg.input.recordId`.

## 2. Is a smaller path available under existing authority?

No.
- **Swapping the two ends:** the binder requires an application's source to
  be credit-side (`open-item.ts:1265`), so a refund (debit) cannot be declared
  as the source with the receipt as target.
- **Two confirmations:** two separate operations are two transactions, as
  `settleRefund` shows.
- **`issueWithApplication` today:** Customize cannot author it at all (no
  patch kind carries it), and it only issues the source.

The smallest safe change is a second binding version of the same combined
operation, reusing v1's grant, leg and deferred-check machinery.

## 3. Proposal: `openItem.issueApply/v2` ("issue the target")

**Declaration** (opt-in, owner-declared on the application type, v6
`openItemApplications[]`): a new optional key `targetIssue: { operationId }`,
mutually exclusive with `issueWithApplication`. The binder refuses it unless
all of the following hold:
1. **It is the target type's own issue.** `operationId` is the target item's
   own `issue.operationId`, and no other open-item issue, carry-in or adopt
   operation exists for that target type. So on that declaration the target
   **cannot be posted alone**: its only issue is the combined one.
2. **One target-issued application.** The target type is named as the target
   of exactly one application declaring `targetIssue`.
3. **Ends match.** Source and target share a direction (both receivable or
   both payable) and scale, and the source is credit-side and the target
   debit-side, as today.

**Binding** (`open-item.ts`): `{ bindingVersion: 'openItem.issueApply/v2',
issue, apply }`. Its shape is identical to v1. The executed meaning is that
`issue` issues the **target** and `apply` applies one named, existing,
posted **source** to it for the target's whole total.
- It is mapped in `OPEN_ITEM_BINDING_CAPABILITY` to the issue capability.
- It replaces the target item's ordinary issue binding.
- A new operation reader rung (next free number after 125, in
  `reader-rungs.ts`) is floored by `declaresIssueApplyContract` extended to
  `targetIssue`. A runtime below that rung refuses the release.

**Input** (issue leg, confirmed by the person): the issue's own arguments
plus `application: { applicationId, source, sourceRevision }`. The apply leg
is `recordId = source`, `expectedRevision = sourceRevision`, and one line
`{ applicationId, target: <issued record>, amount: <issued total> }`.
- The amount is never supplied separately: the server sets it to the issued
  total.
- Review rows show the posting (as today) and a line naming the source
  document's number, its current balance and the amount applied.

## 4. Execution, locks and verification

**Executor** (`open-item-capability-executor.ts`): a `#issueTarget` beside
`#issueApply`, with the same lock order as every posting path:
1. the counterparty;
2. the two item rows in sorted record-id order;
3. the journal counter.

**Checks under the locks.** Each failure is refused with an existing
`openItem.*` code, and both legs roll back:
- **Target:** state draft, revision as reviewed, total greater than 0.
- **Source:**
  - live, of the declared source type, and posted (`open_item_post_dispositions`
    holds an entry);
  - state open or partially settled, revision equal to `sourceRevision`;
  - the same company, counterparty link and currency as the target;
  - a balance at least equal to the target total.

**Write order:** `#issue`, then `#post` (one journal entry, the target's),
then `#apply` with the source as `recordId`. The apply writes no entry.

**Database** (one migration, no table change):
- `open_item_post_binding` resolves v2 legs exactly as v1 legs.
- `open_item_consume_leg` accepts the v2 version.
- `open_item_verify_legs` branches on version. For v2 it requires:
  - the application is live from `leg.input.recordId` (the source) to
    `issue.input.recordId` (the target);
  - its amount equals the target's total;
  - `issue.input.arguments.application` equals the leg's source and line.
- The v1 branch stays byte-for-byte unchanged.
- The deferred `open_item_verify_post` trigger keeps "neither leg commits
  alone" and the existing `unpostedEnd` check, which now covers the source
  as already posted.

**Permissions:** none new.
- The issue leg needs the target type's issue permission; the apply leg needs
  the application type's create permission. Each leg's grant is its own, as
  in v1.
- The person must also hold the live read of the source type.

**Retry:**
- The same idempotency key replays the same trust result, with no second
  journal or application (the existing gateway).
- A new key after success is refused: the target is no longer draft.
- A concurrent second target against the same source serializes on the
  source row lock, and its re-checked balance refuses the over-application.

## 5. Corrections and removed allocations

- **Correcting a mistaken refund:** the existing, separately confirmed
  `unapply` of that application (source balance restored), then the existing
  `void` of the target (journal mirrored). A void of an applied target stays
  refused (`openItem.notOpen`), as today.
- **Allocation removed, target not voided:** the target is an open debit
  that is owed: cash went out and the credit is back. The books stay
  balanced and true, and nothing re-posts.
  - Declaring `targetIssue` therefore requires the application's
    `unapplyOperationId`. Without it, a posted target could never be
    corrected.
  - An atomic unapply-and-void is a later, separate option, not part of this
    packet.
- **The source** is never voided by this path.

## 6. Back-compatibility

- Releases without `targetIssue` bind, floor and execute exactly as before.
- v1 releases keep the v1 binding and the v1 SQL branch.
- Already-published refunds (separate issue and apply, as in `settleRefund`
  and the Customize refund) keep their ordinary issue. Moving one to v2 is a
  new, reviewed release, and the binder then refuses any leftover standalone
  issue.

## 7. Smallest file and contract set

- **Canonical model:**
  - `packages/canonical-model/src/open-item-schema.ts`: the declaration key;
  - `open-item.ts`: binder validation and v2 binding;
  - `reader-rungs.ts`: the rung.
- **Executor:** `packages/postgres-provider/src/open-item-capability-executor.ts`
  (`#issueTarget`, input parsing and review rows).
- **Migration:** one, `db/migrations/0NNN_open_item_issue_target.sql`, with
  the three function bodies above.
- **Tests:** below.
- **Not touched:** Customize authoring, routes, UI, shared web contracts and
  grants. Authoring the declaration is a later packet.

## 8. Independent tests

- **Unit (binder):**
  - accepted only when the declaration is the target's sole issue;
  - refused with a second issue, a carry-in, missing unapply, mismatched
    direction or scale, or both keys on one application;
  - a reader floor below the new rung refuses.
- **Unit (executor, no database):** input shape, server-set amount, and
  review rows naming the source.
- **PostgreSQL, fixture types** (no first-party names, like
  `open-item-issue-apply.test.ts`):
  - one confirmation issues the target, posts one entry and settles both
    items;
  - refusals, each leaving no journal, no application and the target still
    draft:
    - a draft, void, foreign-customer, other-currency, stale-revision or
      short-balance source;
  - concurrency and retry:
    - two concurrent targets on one source: one succeeds;
    - the same key replays; a new key is refused;
  - commit-time checks:
    - forcing the apply leg off makes the deferred check refuse;
    - a v1 operation still passes;
  - unapply then void restores the source and mirrors the journal.
- **Signed-in:** a variant of `settleRefund` issuing the refund with
  `targetIssue`. It asserts the books never hold the posted refund without
  its application.
- **Expected-red controls:**
  - the v2 branch of `open_item_verify_legs`;
  - the sole-issue binder rule;
  - the source-posted check.

## 9. Staged packet order

1. **Model:** declaration, binder, binding and rung, with unit tests. Inert,
   since no executor accepts v2 yet and a release declaring it is refused.
2. **Database:** the migration and its PostgreSQL tests on fixture types.
3. **Executor:** `#issueTarget`, review rows and the end-to-end PostgreSQL
   tests.
4. **Signed-in:** the `settleRefund` variant.
5. **Later and separately chartered:**
   - Customize authoring of `targetIssue` for the refund design, through the
     existing shared review;
   - an optional atomic unapply-and-void.

Each stage is independently mergeable. Nothing reaches a tenant until stage 3
lands and a release declares it.
