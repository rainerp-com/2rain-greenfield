FIX LANE UNIVERSAL-CALCULATIONS-2. Continue branch packet/UNIVERSAL-CALCULATIONS-2 from its current tip (git fetch origin; git switch packet/UNIVERSAL-CALCULATIONS-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/UNIVERSAL-CALCULATIONS-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS FOR THIS ROUND (owner delegated; record each): (1) A stored total over a record's lines must never be stale after any committed write. For each of the three stale routes write the failing case FIRST, then close it: prefer making the refresh run after ALL line writes of the same transaction (header-driven re-derive, progress-source edits and archives); where that is not a small change, refuse that shape at compile time with a plain message. A shape that is neither refreshed correctly nor refused is not acceptable. (2) Scope the two line lookups by company. (3) Slice (c) (formulas as default values) stays unbuilt; list it as a follow-up. This is the last planned round: keep the diff small.

===== REVIEW =====
VERDICT: REVISE a2fb4b2e89f5a647e5bbd1287f6b1568ad5ad576

Third read (re-review after the second fix round). Reviewed: origin/packet/UNIVERSAL-CALCULATIONS-2 at a2fb4b2e89f5a647e5bbd1287f6b1568ad5ad576, diff 2ca09d60e..a2fb4b2e8 (10 commits, 13 files, 6 production files), read from a `git archive` of the tip. Merge-base with origin/claude/batch-240 is 3071170a5 (as expected). Read-only, nothing executed: every "green"/"red" is the lane's claim. No migration, no GRANT/REVOKE/SECURITY DEFINER line, no new reader rung (ruling 3 rides rung 128; renumber at integration).

Why REVISE: every finding of the previous review is really fixed in production code (section D). But the new ruling-3 code (a STORED formula over a total of the record's lines) keeps the stored value current only for a direct, immediate line write. Three other admitted shapes change the lines (or what they hold) without refreshing the header, so a stored amount is silently stale: today that is a wrong stored figure that people, lists, validations and guards read (no posting can read a stored total yet, section 3); the day one can, it posts stale. I found no compile refusal for these shapes.

How sure: the runtime side of 1a-1c is traced line by line. The bind side (that each shape is admitted) is by reading, not by running: 1a is supported by the G16 unit case "fix round 2: a total of the value on any record but its header..." whose last assertion places a total of a header-reading line value on its own header; 1b and 1c by the absence of any refusal in `storedTotalRead`, `headerReadRefusal` and `progress.ts`. So for each: write the failing case FIRST and see it red at a2fb4b2e8. If one is not red, record which refusal answered and add no code for it. This is small to close: one refusal each at bind (deny by default, the pattern `storedTotalRead` already uses), or a runtime refresh.

You are the fix lane. You have not seen this review. Continue the same branch from a2fb4b2e8 (never rebase or force-push). Keep everything already built. Do section 1 (required), section 2 while you are there, section 3 in the record/tests. Do not weaken any existing test, control or limit. Line numbers are of `packages/postgres-provider/src/module-runtime-interpreter.ts` (MRI) and `packages/canonical-model/src/line-totals.ts` (LT) at the tip.

## 1. Silent defects (MEDIUM, wrong stored amount) — ruling 3's stored total goes stale

Common cause: `refreshHeaderTotals` (MRI 4725) runs once, at MRI 2376, only for the record being written taken as a LINE, and only reads rows already written. `storedTotalRead` (LT ~2170-2260) refuses lines written by the server, fills, templates and generations, but not the three shapes below.

1a. A header edit that re-derives its lines. Order in the ordinary write path: the header's own `deriveStoredDecimals` (MRI 2241) reads the totals over the lines as they are; the header is written (2300); then `rederiveHeaderLines` (2351 -> `rederiveLine` -> `updateRecord` 5351) rewrites every line value that reads a changed header field; `refreshHeaderTotals` (2376) is then called with the HEADER as `currentEntity`, finds no relation where it is the line, and does nothing. `rederiveLine` itself never refreshes.
Scenario: contract has number `Days`; line `Rental net = Rate * [Contract].[Days]` (a G16 header read, admitted); contract stores `Eighth = round(sum([Lines].[Rental net]) / 8, 2)`. Edit `Days` 3 -> 5: every line's Rental net changes in that transaction, `Eighth` stays computed from the old nets until someone happens to save the contract or a line again. Same for a transition that carries a patch.
Fix (choose, record it): after `rederiveHeaderLines` returns changes, re-read the header's totals and recompute its stored formulas in the same transaction (the header row is held; mind the revision the caller already consumed), OR refuse at bind a stored total whose summed line value reads the header, directly or through a chain of the line's derived values. PostgreSQL case (edit the header field -> stored total equals the formula over the lines as left) + expected-red control.

1b. A progress "floor" edit. `packages/canonical-model/src/progress.ts` ~176-194 marks EVERY active update and archive operation of a progress measure's source line type `action: 'floor'`. For those, MRI 2321-2330 does not write the line: it only projects it (`projectProgressSourceEdit`), and the real UPDATE/archive runs later in `afterReceipt` (MRI ~2744-2757, `writeSource`). `refreshHeaderTotals` (2376) has by then read the lines BEFORE the edit, found the header's value unchanged and skipped. G16 guards its own analogue here (`progressEditTouchesHeaderRead`, MRI 2336-2347); ruling 3 has no guard, and neither `storedTotalRead` nor `progress.ts` refuses a stored total over a measure's source lines.
Scenario: order lines are a progress source (billed or delivered by progress); the order stores `round(sum([Lines].[Amount]), 2)`. Every ordinary edit or archive of an order line leaves the order's stored total at the previous value.
Fix: refuse at bind a stored total whose lines are a progress measure's `sourceLineType` (simplest, deny by default), or refresh inside the deferred write. Unit/PostgreSQL case + control.

1c. A header value derived FROM the total formula, read by a line. The last loop of `bindLineTotals` (LT ~4219-4227) refuses a line reading a header field only when that field itself is in `totalReads` (reads a total directly). Header `A = round(sum([Lines].[Qty]),0)` (stored), header `B = A * 2` (stored, plain number), line value `= [Qty] / [Header].[B]`: admitted. A line write refreshes A and B by a direct `updateRecord` in `refreshHeaderTotals` (MRI 4827), which never calls `rederiveHeaderLines`, so the OTHER lines reading B are left stale.
Fix: make the refusal transitive (any header field whose derivation depends, through the header's derived chain, on a field in `totalReads`). Unit case + control.

Also check and state in the record (not verified here; same class): a stored total whose summed line field is itself a stored total formula of the line's own lines (project -> contracts -> contract lines). `refreshHeaderTotals` is not recursive: the contract's refreshed value is written by a direct `updateRecord`, and the project's stored total over it is not refreshed. Refuse at bind or recurse.

## 2. Low silent items (fix while there)

2a. Unscoped line-row lookups. `refreshHeaderTotals` (MRI ~4770-4783) and the owner read in `documentIsPosted` (MRI 4880-4895) select the line by record id with tenant and environment only and take `rows[0]`. Company-owned tables key on company + record id, so an id can exist in two companies (`readRecordCompany`'s own comment, MRI ~5500); `lockTotalledParents` scopes the same read with `editCompanyClause(entity, values, input.editCompany)`. With a colliding id the refresh can pick the other company's line: that company's header is locked/re-derived and the writer's own header is NOT refreshed (stale total); `documentIsPosted` can answer from, and lock, the other company's document (section 0 again by a narrower door). Reach: someone must create, in another company, a line with the same record id as the victim's line (ids are caller-supplied; the key is tenant, environment, company, record id: `packages/compiler/src/storage.ts` ~834), and the unordered `rows[0]` must pick it; every other read of the write is pinned (`readRecordCompany` with `pinnedCompany`). Same harm as r2's section 0 behind a much higher bar, hence low, but fix it now. Add the `editCompany` clause to both. (`readHeaderOperands` has the same older pattern; fix it too or record why not.)

2b. A header with a stored total but no active update operation carrying it: `refreshHeaderTotals` finds no `headerUpdate` and silently skips, so the value stays at its create-time 0. Refuse at bind (as G16 does: "needs an edit action").

2c. If the header's update is not allowed in the header's current state, or the line writer cannot pass the header's edit checks, the line write is refused by the header's refusal. Loud; say so in the record so it is a decision, not a surprise.

## 3. Announce-themselves / record / tests (follow-ups, not blocking alone)

- `release-verification-service.ts` `#currentRevision` (~2821): throws `VERIFICATION_PROBE_RECORD_UNREADABLE` when the parent type has no by-id `get` query; before, the probe assumed revision 1 and such a package verified. Loud, but on the release path: fall back to 1 when no query exists, or prove every type with a `restrict` relation has one. The change itself is not a weakening (the witness still demands `MODULE_ARCHIVE_RESTRICTED`).
- Record line 3 is the required text plus an exception; record-claim head is 708902d5f, the parent of the record commit a2fb4b2e8 (normal for a docs-only last commit; say so or re-point).
- `refreshHeaderTotals` docstring says a posted header's changed total is "refused MODULE_POSTED_AMOUNT_FROZEN": in fact once posted the totals are not marked changed (MRI 4589), so the value is silently kept unless another operand changes. Reword. "Frozen at issue" has no PostgreSQL proof and no control; the record says so honestly (unreachable today: G13 refuses totals over open-item lines; the only document posting has no fields). Owed the day either opens.
- The ruling-3 PostgreSQL case comments "archive and restore" but never restores or state-moves a line, and asserts the edit with `notEqual('38.48')` instead of the exact value. Add restore, and an exact number.
- No control or test covers the four deny-by-default arms of `storedTotalRead` (server-written lines, line fill, record template, generation). The key names match their schemas (checked), but one mutation per arm is owed since each guards a line-insert path that never refreshes (MRI 1725, 2493).
- Per-line generation targets (X5-DOCGEN-3a) were not traced against the generation arm; confirm.

## Previous review (r2) — verified fixed in production code

- 0 company boundary: `documentIsPosted` (MRI 4868-4919) carries the document's company predicate; no company -> "not posted", no read, no lock. Closed on the create path (the r2 scenario). On the update path it replaces the pinned `input.editCompany` with the owner of an unscoped line read, so it is closed only while record ids do not collide across companies (2a). No fail-open for a line without a company: the compiler forces a child line to share its parent's company ownership (`conformance.ts` ~2940). The PostgreSQL case holds B's row `FOR UPDATE` in a second connection and asserts no wait, NOT_FOUND, never FROZEN: a real probe. Control `posted-document-read-in-company` genuine.
- A4: `deriveStoredDecimals` takes the view and calls `postedRulesFor` itself (MRI 4531); no call site can omit the rule. Control re-pointed at the one site; genuine. Line-create-under-issued and apply/unapply/void PostgreSQL cases present. The "no document-posting case can be built" argument is accepted as stated.
- B1: `fieldsReadByManyRoutes` + bind refusal at both sites; control genuine.
- C: header branch decided positively by `parentScopedChild`; new control genuine, old one kept.
- A2 (ruling 3) built for the direct line write: order is line write, then refresh, same transaction, header locked, audit rows on the line's change document (`header.<id>.<field>`). Controls `stored-total-refreshed-by-line-write`, `stored-total-reread-every-draft-save`, `line-never-reads-total-formula-of-header` genuine by reading.
- A3 record rewritten; B2 noted. Tests changed this round: one refusal assertion replaced because ruling 3 reverses it; the removed inline storage-plan query became a helper. Nothing weakened.

## Controls

Not genuine: none. Checked mechanically at the tip for this round's six new and three re-pointed/extended entries (both manifests): each `original` occurs exactly once in its file; every kill name and expected message exists in its test file. Missing: a control for the second absence-default site (`totalRoutedTwice`, LT ~4093; only the first site is mutated); controls for the four `storedTotalRead` arms (section 3); "frozen at issue" (unreachable, section 3).

## Ruling 1 slice (c) not built — is what IS built safe to merge without it?

(c)'s absence adds no risk: nothing half-built is offered (this round's diff touches no `packages/customization` file, its one editor change is the stored-total fill, and r2 found no (c) entry at 2ca09d60e). What blocks the merge is ruling 3 as built (section 1), not (c). With section 1 closed, (a), (b), (d) and ruling 3 are safe to merge and (c) can be its own lane. If speed matters more than ruling 3, the lane can also restore the previous refusal of stored totals and merge the rest: (a), (d) and the r2 fixes stand on their own.

## Generic?

Yes: the stored total is the same derived-value member on any owner-built record with lines, through the same draft-preview-approve path, and the editor drafts it. No one-off feature.

## Rulings for the owner that look wrong

None. The lane's choice to leave (c) unbuilt against orchestrator ruling 1 is stated openly in the record this time.

## Framing

The template's question fit: "store a wrong amount" is exactly section 1. The re-review bar (REVISE only for medium silent production defects) did not steer the verdict either way.
