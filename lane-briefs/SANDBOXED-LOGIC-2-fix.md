FIX LANE SANDBOXED-LOGIC-2. Continue branch packet/SANDBOXED-LOGIC-2 from its current tip (git fetch origin; git switch packet/SANDBOXED-LOGIC-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/SANDBOXED-LOGIC-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR NOTE: one-commit round. Fix exactly the finding below (stale Amount left in the patch when the recomputed value equals the stored one), add the reviewer's header edit (Quantity 4, Factor 4) to the PostgreSQL test and one expected-red control, and check any third formula reading the same value. Also keep shard postgres-113 under the 480 s budget: if your files push its estimate past ~380 s, move the new file to a new shard (regen-shared). GitHub Actions is unavailable (billing lock): dispatch nothing; your sandbox runs are the evidence. Nothing else.

===== REVIEW =====
VERDICT: REVISE 5c3a5ece511dbf28df66c99c82357cd6ba5e7f18

Fourth read (re-review after the L-A fix round). Reviewed: origin/packet/SANDBOXED-LOGIC-2 at 5c3a5ece511dbf28df66c99c82357cd6ba5e7f18 (the expected tip), in the clone /home/rvham/2rain-fix242. Merge-base with origin/claude/batch-240 is 3071170a5 (as expected). Diff read: 8c9b44f66..5c3a5ece5 (2 commits, 4 files: 19 lines of production code in `packages/postgres-provider/src/module-runtime-interpreter.ts`, one new PostgreSQL test, two controls, the record), plus the callers around it at the tip. Read-only: nothing was run (no pnpm, no tests, no PostgreSQL); every statement below is from reading. Written to the fix lane, which has not seen this review.

Framing check: the prompt narrowed this round to "is L-A really fixed, and did the fix add a new silent defect". It did steer: I did not re-open anything outside the quantity redo and `deriveStoredDecimals`.

## What is fixed

- **L-A, the scenario as the third review wrote it — fixed in production code.** `deriveStoredDecimals` (`:4469`) takes `keepPatched` (`:4490`); at `:4563-4568` a derived field none of whose operands changed takes the value the write already carries instead of the stored one. The quantity redo (`:5689-5698`) is the only caller that passes it. Walked through: header Factor and Quantity change, `rederiveLine` (`:5227`) puts new Net price in the patch, the block changes the entered amount, the redo keeps new Net price as the working value and computes Amount from it. The other callers (`:1702`, `:2253`, `:2454`, `:5259`, `:5617`) are unchanged, and for them the flag is off.
- **Follow-up 2 (the quantity redo had no test and no control) — done.** `test/postgres/logic-block-quantity-entry.test.ts` reaches the branch on create, two edits and a header re-derive; `logic-block-quantity-redo` removes just the branch.
- No existing test, control or limit was weakened. No migration, no GRANT/REVOKE/SECURITY DEFINER change, no reader rung.

## Silent defect (blocking): L-A is only fixed when the new amount differs from the stored one

**Where:** `deriveStoredDecimals`, `:4589-4594`:

```
if (prior) {
  if (sameDerivedValue(field, prior.values[field.fieldId] ?? null, value))
    continue;                       // <- the patch entry is left as it came in
  changed.add(field.fieldId);
}
patch[field.fieldId] = value;
```

`patch` starts as `{ ...input.patch }` (`:4543`). In the redo, `input.patch` is `{ ...prepareQuantities(...), ...blockValues }` and `prepareQuantities` copies through everything it was given (`quantity-mutation.ts:227`, `const patch = { ...ctx.patch }`), which on the `rederiveLine` path is `submitted.patch`: the values the header's re-derive computed BEFORE the block ran. So the redo's incoming patch already holds an Amount computed from the OLD quantity. When the redo recomputes Amount and the result happens to equal the STORED amount, it hits `continue` and the stale pre-block Amount stays in the patch and is written by `updateRecord` (`:5273`). `rederiveAfterLogicBlocks` handles exactly this case (`:4866-4871`, `delete patch[field.fieldId]`); `deriveStoredDecimals` does not, because before this packet its incoming patch never carried a derived value that a later step could invalidate.

**Scenario (by reading, not run), continuing from the last state of your own test** (header Quantity 8, Factor 2; line Quantity per 3, Unit price 10, stored Required 24, 2 BOX, Net price 20, Amount 40). Edit the header to `{ Quantity: 4, Factor: 4 }` — half the quantity at double the price:

1. `rederiveLine` first pass: Required 12, Net price 40, Amount = 40 x 2 (the old entered amount) = 80. All three differ from stored, all three are in the patch.
2. Inside `prepare`, the first pass at `:5617` leaves them (it recomputes Amount from the reset Net price as 40 = stored, `continue`, patch keeps 80).
3. The block reads Required 12 and sets 1 BOX.
4. The redo: Net price kept at 40 (your fix), Amount recomputed = 40 x 1 = 40, equal to the stored 40 -> `continue`. `patch[Amount]` is still 80.
5. Stored: Net price 40, 1 BOX, base 12, **Amount 80**. Correct is 40. Nothing refuses; a later unrelated edit does not correct it (Amount's operands do not change).

Any header edit whose correct new amount equals the stored amount hits it ("double the quantity, halve the price" is the ordinary case). Before your fix the same edit stored 20 x 1 = 20, so this is the remainder of L-A, not a new area. Your test cannot see it: its recomputed 40 differs from the stored 90.

**Second face of the same gap:** a third formula reading Amount (say Tax = Amount x a rate). First pass puts Tax-from-80 in the patch. In the redo Amount is recomputed to the stored value, so it is not added to `changed`; Tax's operands are then "unchanged", and `keepPatched` keeps the patch's Tax-from-80 as both working value and stored value. So the fix must also treat "recomputed value differs from the value the patch carried" as a change for the fields after it.

**Fix expected:** under `keepPatched` only (the first pass at `:5617` works from reset values and must NOT drop the header re-derive's correct values), when a recomputed value equals the stored one: remove the field from the patch, and if the patch had carried a different value, add the field to `changed` so its dependents recompute. Equivalent and perhaps cleaner: compare the recomputed value against the working value it replaces, as `rederiveAfterLogicBlocks` does at `:4863-4871`. Add the header edit above (`{ Quantity: 4, Factor: 4 }` after the existing last step; assert Amount 40) to `logic-block-quantity-entry.test.ts`, ideally with a third-step formula, and one expected-red control that removes the new deletion. One commit; nothing else.

## Announce-themselves issues (one line each)

- Shard `postgres-113` now sums to 420 s by its own estimates (line-fill 120, record 200, the new file 100) against the 480 s budget the record cites; the record measured `-record` alone at 300 s. Expect a budget red at integration; move the new file to 114 or a new shard.
- `rederiveLine` raises the FIRST pass's overflow (`:5272`) after `prepare`, so a line whose pre-block Amount (new Net price x old quantity) overflows is refused even when the block's quantity would fit. Loud; same class as the third review's first announce item.
- The record's "Third review -> what changed" says the L-A fix is complete; reword after the fix above.

## Controls

- `logic-block-quantity-chain`: genuine. Its `original` occurs exactly once (`:4565`); replacing `keepPatched` with `false` restores the third review's defect and the test's last assertion (`STALE_CHAIN`, 30 vs 40) is the one that sees it; the control's `expected` text matches the assertion message.
- `logic-block-quantity-redo`: genuine by reading. Its `original` occurs once (`:5650-5651`); with the branch off, the block's 6 EA is stored without the entry being prepared and the create's `STALE_BASE` assertion compares the base. Not verified here that the create is not refused first (which would be a different red); the record says both ran red and restored on 48557d2 (2/2).
- Missing: a control for the equal-to-stored case above (it comes with the fix).
- The evidence-field trimming is local to the new test's fixture; no shared helper changed. The test is picked up by its `// postgres-suite:` header like its siblings.

## Not re-opened

The third review's follow-ups 3-6 and its announce items: the orchestrator deferred them; they stand as written there.

## Rulings for the owner

None new this round. The lane's statement that a formula cannot read the base quantity of an entry whose base unit its header names (so the test's Amount reads the entered amount) was taken from the record, not traced.
