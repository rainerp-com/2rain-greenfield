VERDICT: FIX

Static read only: the permission layer blocked linking dependencies into scratch, so I ran no test, tsc or expected-red control. Every finding below is from reading the code.

1. **`apps/web/src/customize-screen.ts:3153` and `packages/customization/src/line-fill.ts:279-294` — "Line number" is offered as a number and defaults to Multiply.**
   - Wrong: every Customize line table gets a required integer "Line number" (`apply/line-table.ts:145`). The offer pairs it by label with `number: true`, and the form pre-selects Multiply for every number pair.
   - Example: follow the record's own "Test it yourself" step 3 (it never mentions Line number). Work order for 20, list makes 4: lines arrive numbered 5, 10, 15. Work order for 1, list makes 4: line 1 × 0.25 rounds to 0, so the whole fill refuses `lineFill.roundsToZero`. The drafter prompt also lists it as "(number)".
   - Fix: mark the line-number pair `number: false` so it is copy-only, and have apply refuse `scaled: true` on it. Add a test that submits the form with defaults.

2. **`packages/customization/src/line-fill.ts:295-310` — link pairs are matched by target record type only.**
   - Wrong: for each target line link, the code takes the first source line link to the same record type and labels the pair with that type's name. Fields are matched by label; links are not.
   - Example: Parts list lines and Work order lines each have "Item" and "Alternate", both links to Item. The form shows two rows both labelled "Item", both defaulting to Copy. Work order "Alternate" is filled from the parts list's "Item", so every filled line carries the wrong alternate.
   - Fix: match links on the label slug in the relation ID, as fields are matched on label. Label the pair by the target link's own name, and offer no pair when the match is ambiguous. Add a two-links-to-one-type test.

3. **`test/evidence/BOM-1.expected-red.json:59-76` — the all-or-nothing control does not test all-or-nothing.**
   - Wrong: the mutation drops the repeated row, so the press succeeds and the test reds at `assert.rejects` (`test/postgres/line-fill-member.test.ts:258`). The assertions that prove nothing was left behind (`:263`, `:270`, `:271-275`) are never shown to bite.
   - Example: a change that committed lines 1-2 and then surfaced the line-3 error would not be caught by this control. The rejection and leftover-lines assertions also share one message, so the red cannot say which fired.
   - Fix: mutate so the failure is swallowed after partial inserts (savepoint around `insertRecord` at `module-runtime-interpreter.ts:1620`, roll back to it, continue). Require the red on the claims or line-count assertion, with its own message.

4. **`docs/execution/packets/BOM-1.md:40` — snapshot (I1, amendment 5, H9) has a test but no control that reds it.**
   - Wrong: `bom1-snapshot-live-lines` reds "an archived source line was filled", which is claim 4 (the read at the press). The claim 6 assertion "editing the source changed the filled lines" (`line-fill-member.test.ts:244-248`) reds under no listed mutation.
   - Example: the record credits this control to "claims 4, 6", yet it never touches the after-the-press path.
   - Fix: either add a mutation that reds that assertion, or change the Controls line to credit claim 4 only and state that I1 has a test and no red. The Decisions line already says the snapshot is structural.

5. **`packages/customization/src/apply/line-fill.ts:96-121` and `line-fill.ts:279-294` — the screen offers targets the binder refuses, and apply passes them.**
   - Wrong: design §3.4 puts these refusals in apply as sentences. The offer and apply know nothing of calculated, total, roll-up, tax or measured fields (`canonical-model/src/line-fill.ts:163-180`, `:213-216`).
   - Example: both line tables have a calculated "Line total". The form offers it with Multiply pre-selected, and the draft fails with `COMPILER_TYPE_INVALID` rule `lineFill.unwritableTarget` instead of a sentence. Announced, not silent.
   - Fix: exclude the binder's protected and measured fields from `lineFillOffers`, and refuse them in apply with a sentence.

6. **`packages/customization/src/apply/line-fill.ts:58-71` — a tenant-shared source is accepted, against design §3.4.**
   - Wrong: only the target's `companyOwnership` is checked. The design says a source that is not company-owned is refused; claim 2 says only "shared target", and Decisions does not record the change.
   - Example: `fillHostPatches(true)` (shared Pattern) plus `fillMember()` applies and compiles. X29 allows this on purpose, so no boundary is crossed.
   - Fix: add the refusal, or add one Decisions line saying shared sources are allowed as in X29.

7. **`packages/customization/src/upgrade-replay.ts:462-468` — comment says more than the code does.**
   - Wrong: the comment says "a retired record type or source type"; the code checks `[patch.recordType]` only. Claim 3 as worded is true.
   - Example: replay onto a release that retired Pattern gives `INCOMPATIBLE_TYPE`, not `RETIRED_TARGET`.
   - Fix: resolve the link's target and include it, or correct the comment.

**Checked and sound by reading**
- **Arithmetic:** the packet adds none. `scaledLineValue` is BigInt, half-up once, and money cannot be multiplied or copied. The test's expected values (5.63, 2.25, 0.9 for 9 ÷ 4) are right.
- **Controls:** all four mutation strings occur exactly once in their files. Controls 1, 2 and 3 would red on the assertion they name.
- **Scope:** changed paths match the record; no SQL, rung or Critical path. The base is the TRAIN-3 tip.
- **Gates:** postgres-64 sums to 420 s against the 480 s budget. The gate numbers are plausible but unverified.

**For the owner**
The fill itself is sound, but the setup form's defaults are wrong in two places: it multiplies line numbers, and it can copy the wrong link when a line has two links to the same kind of record.
Fix those two, and make the "nothing left behind" and "copy never changes" checks able to fail, before this merges.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-7 adopted. BOM-2 is stacked on this branch and merges the fix in. The fix lane runs every control and records that each reds.
