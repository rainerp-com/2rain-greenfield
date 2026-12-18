FIX LANE UNIVERSAL-CALCULATIONS-2. Continue branch packet/UNIVERSAL-CALCULATIONS-2 from its current tip (git fetch origin; git switch packet/UNIVERSAL-CALCULATIONS-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/UNIVERSAL-CALCULATIONS-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE FROM THE ORCHESTRATOR: the review below read 2ca09d60e; your later record commit 04be44477 already answers its 'record untouched' item, so skip that. This run's job, in order: (1) FIRST close the company-boundary hole: documentIsPosted and every lookup of a caller-named document must carry the company predicate and run only after the write's own authority checks; another company's document is indistinguishable from a missing one, and is never locked. Control required. (2) Add the missing proofs the review lists (document-posting PostgreSQL case, line-create, header re-derive, settlement-still-works, a control per rule site, the parent-relation-only replacement control). (3) Then build what your record says is not built: ruling 1 slice (c) and ruling 3 (a formula containing a total is storable and frozen at post), as the earlier fix brief (git show origin/claude/lane-briefs~1:lane-briefs/UNIVERSAL-CALCULATIONS-2-fix.md, or your own record) states them. Commit and push after each of the three parts so partial work survives. If part 3 cannot finish, the status line says exactly which slice is missing.

===== REVIEW =====
VERDICT: REVISE 2ca09d60ee580e93bd94ebd7e8ea1b8e253530f1

Re-review of the fix lane. Reviewed: origin/packet/UNIVERSAL-CALCULATIONS-2 at 2ca09d60ee580e93bd94ebd7e8ea1b8e253530f1 (re-read after a fresh fetch; the branch did not move), diff 056e326366415158381307e230eface277eb85d4..2ca09d60e (4 commits, 14 files: 5 production files, 2 manifests, 2 fixtures, 5 test files). Read-only, nothing executed: every "green"/"red" below is the lane's claim, not measured here. No migration, no GRANT/REVOKE/SECURITY DEFINER line. No new reader rung.

Why REVISE: the code fixes for the first review's items (S1-S4, L1, L3, L4) are real and I found nothing in them that stores or posts a wrong amount. But (1) the fix opened one company-boundary hole (section 0); (2) the fix brief's three orchestrator rulings were "required" and two of them are not built at all; (3) the record was not touched; (4) part of the proof the brief ordered is missing. The lane looks like it stopped after the review items and before the rulings.

The first review is embedded in your fix brief (`git show origin/claude/lane-briefs:lane-briefs/UNIVERSAL-CALCULATIONS-2-fix.md`, under "===== REVIEW ====="); item names S1-S4 and L1-L5 below are that review's.

You are the fix lane. You have not seen this review. Continue the same branch from 2ca09d60e (never rebase or force-push). Keep everything the last four commits did; do NOT redo S1-S4. Do sections 0, A, B and C below; D is what not to rework. Do not weaken any existing test, control or limit.

## 0. Silent defect introduced by the fix (MEDIUM, company boundary)

`documentIsPosted` (`packages/postgres-provider/src/module-runtime-interpreter.ts` ~4629-4686) looks the document up by id with tenant and environment predicates only, no company predicate. That lookup existed before the fix; the fix (a) added `FOR NO KEY UPDATE` to it and (b) moved the `MODULE_POSTED_AMOUNT_FROZEN` throw inside `deriveStoredDecimals`, ahead of the write's own checks. On the ordinary line CREATE path (~2241) the document id is caller input (`input.relations[...]`), and I found nothing before the derive that checks the parent's company (`requireActiveCreateLegalEntity`, numbering, date-time and address resolution, `freezeSelectionHeader`, `resolveStoredValues` come first; the relation-target checks answer later, in the prepare/execute step). `readHeaderOperands`, called right after, does carry the company predicate and its own comment promises "another company's header is never read or locked".

Scenario: a writer in company A creates a line (of a line type with any stored formula) naming the id of company B's document. B's row is locked for the length of A's transaction, and A's answer depends on B's state: `MODULE_POSTED_AMOUNT_FROZEN` if B's document is issued/posted, the ordinary not-found refusal otherwise. One bit about another company's document and a lock on it; before the fix the frozen answer was raised only after the write's own checks, so the not-found refusal answered first.

Not verified: whether a layer outside this file (the gateway) already refuses a foreign-company relation before the interpreter runs. Check; whatever you find, fix it here: add to the document lookup the same company predicate `readHeaderOperands` uses (the stored line's company on an update, the writer's on a create); a document not found in that company counts as "not posted" so the existing by-name refusal answers. One PostgreSQL case (company A line create naming company B's ISSUED document -> the not-found code, never FROZEN, and B's row not locked) and an expected-red control that removes the predicate.

## A. Required work that is missing (announce-themselves, but blocking)

A1. Ruling 1, slice (c), is not built. Nothing in the diff lets a formula be a default value, a condition (visibility, required, move guard) or a price/billing input; the record at the tip still says "(c) ... is NOT built ... needs an orchestrator charter". The orchestrator ruled it is NOT optional. Build all three through the same formula language and the same Customize draft-preview-approve path (generic: any owner-built record, draftable by the AI drafter), each with a PostgreSQL case and an expected-red control. If one of the three truly cannot be built in this packet, say exactly which and why in the record's first lines; do not leave it under "Not built" as a design question.

A2. Ruling 3 is not built. A formula containing a total (`sum([Lines].[X])` etc.) is still placed only as a read-time derived total (`packages/customization/src/formula-text.ts`, the aggregate branch of `parseFormula`; the PostgreSQL case "(b) a formula over the total of the lines is computed on read" is unchanged). The ruling's words: such a formula CAN be a stored field, "recomputed at save while the document is a draft, frozen at post/issue". The invariant that must hold: at the moment of post/issue the stored value equals the formula over the document's live lines at that moment, and never changes afterwards (same `MODULE_POSTED_AMOUNT_FROZEN` rule). How you get there is yours to choose and record (my reading: a line add/edit/archive/restore on a draft must refresh the header's stored value in the same transaction, or the post/issue step must recompute it under the header lock before posting reads it; a value refreshed only when someone happens to save the header would post stale). This is how a stored money field that a posting or an invoice total reads gets its value, so it needs: a PostgreSQL case (lines change after the last header save -> the value posted/issued is the current total; issued -> line write refused, stored value unchanged), the exact-rounding case, and controls for "current at issue" and "frozen at issue".

A3. The record `docs/execution/packets/UNIVERSAL-CALCULATIONS-2.md` was not changed (last touched at 056e32636). Required by the brief: line 3 exactly `Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)`; record-claim head = the final head; each review item -> what changed; the three rulings recorded as taken. It still claims "(d) has no PostgreSQL proof", "frozen ... raised by refuseDerivedOverflow ... after the write's own checks" and "the value is read when this record is saved (create, or an edit of one of the formula's own fields)": all three are now false (the freeze throws inside `deriveStoredDecimals` BEFORE the write's own checks; every draft save re-reads every linked value). Also still owed in the record from the first review:
- a scope note: the freeze covers stored formula fields only; say what protects read-time totals over a posted document's lines (the compile-forced line freeze) and what does not (totals over the records LINKING to a posted document);
- the decision on settlement/apply/void writes now that the open-item rule is live (they write core fields in non-draft states: state why they never hit `MODULE_POSTED_AMOUNT_FROZEN`, with a test, see A4);
- first review L2: the linked record is read with the server's access plus the company predicate, and the bind-time check is role-to-field, not writer-to-record; say what makes that safe today;
- first review L5: a total over a line value that itself reads a linked record (sum of line weights where weight = `[Item].[Weight]` x qty) is refused with "can only be shown on Item"; decide whether to allow it and record the decision;
- that `test/unit/g16-linked-reads-s2.test.ts` (C4, item-1, amendment 9) and `test/unit/universal-calculations.test.ts` were changed, and why.

A4. Proof the brief ordered that is not there (`test/postgres/universal-calculations-2-posted.test.ts` covers an open item only: header update and line update):
- a document posting (not an open item) on PostgreSQL: header and line;
- a line CREATE under an issued/posted document (sites ~1693 and ~2443 of `module-runtime-interpreter.ts`);
- a header change that would re-derive lines of an issued document (`rederiveLine`, ~5089);
- a transition that carries a patch out of / within issued states (the S3 scenario itself);
- the quantity-entries site (~5445);
- on the issued fee note of the posted fixture, an apply (settlement), an unapply and a void still SUCCEED and leave every stored formula value unchanged (the open-item rule is live for the first time; nothing proves settlement was not broken).
Passing `[]` instead of `postedRulesFor(...)` at 1693, 2443, 5089 or 5445 reds nothing today; only site ~2248 has a control. Add a case and a control per site (or one control per site killing a shared case).

## B. Low silent items found in the new code (fix while you are there)

B1. `absentAs` is still keyed by bare field id: `evaluateDerivedField` `read(key, fieldId)` falls back to `field.absentAs?.[fieldId]` (`line-totals.ts` ~1087), and the binder admits an entry when `termFields` (which names a path by field id alone) holds it (~3059, ~3877). So in exactly the S1 shapes (self-link `[Discount] - [Parent client].[Discount]`, or two links to one type) an absence default declared for one operand silently applies to the other: an absent parent discount is stored as computed-with-0 instead of absent. Either key absence defaults by `pathOperandKey` for path operands, or refuse at bind an absence default on a field id the expression reads through more than one route. Unit case + control.

B2. The freeze now throws before validations, write invariants and the owner's guard (it used to be raised with the overflow, after them). That is the brief's intent, but it changes which code a caller sees on an issued document where a guard also refuses. Say so in the record; check no existing suite pins the older code.

## C. Controls

Genuine (read each mutation against the tip; each `original` occurs exactly once, each kill name and message exists): `link-read-keyed-by-link`, `link-change-keyed-by-link`, `runtime-link-read-keyed-by-link`, `preview-samples-keyed-by-link`, `one-linked-snapshot-per-save`, `posted-amount-frozen-at-runtime`, `posted-rule-on-ordinary-write-path`, `open-item-rule-reads-compiled-item` (now over a catalog the compiler emits, plus PostgreSQL), `posted-read-under-lock` (a real two-connection race), `set-later-link-not-read`, `inline-total-name-not-reused`. `issued-document-counts-as-posted` is acceptable now that the PostgreSQL case is in its kill list.

Older controls: I counted, at the tip, the `original` text of every manifest entry in `test/evidence/` that points at one of the changed production files (254 entries): each occurs exactly once, so the reshaped lines (`refuseDerivedOverflow` calls, `deriveStoredDecimals` argument order, the `path` read) left no stale control.

Still missing:
- The first review asked for a control on the protection `parent-relation-only` used to name (the header branch's `relation.ownership !== 'parentScopedChild'`). `G16-LINKED-READS-S2.expected-red.json` `parent-relation-only` still mutates `source.entity.targetId !== linkedId`; no control was added for the old line. Add one.
- The four unprotected `postedRulesFor` sites (A4).
- Nothing for section 0, B1, A1, A2 yet.

## D. What I checked and found sound (do not rework)

- S1: `pathOperandKey(relation, field)` is used by the runtime read (`readHeaderOperands`), the evaluator's `path` case, `derivedOperandsChanged` (`termOperandKeys`), the header re-derive and restore re-derive change sets, and the editor's sample keys. PostgreSQL cases for two links (7 and 31), a self-link and a line's link to its header's type. The company predicate on the linked read is unchanged; no tenant or company crossing there.
- S2: `postedAmountRules` parses `DocumentPostingBinding` / `OpenItemOperationBinding` and walks `item`, `source`/`target` and both leg shapes; all eight union members are covered. A shape drift now throws (loud) instead of skipping.
- S3: `postedRules` is a required parameter of `deriveStoredDecimals`; all five call sites pass it.
- S4: document read `FOR NO KEY UPDATE` (own row first, then document: existing order; no conflict with the `FOR KEY SHARE` linked read). "Posted only in `state.to`" is sufficient for a document posting: `document-posting.ts` rule 4 requires `to` terminal and rule 5 (`postedReachable`) refuses any declared transition into or out of it, so no later state exists. The header's recomputed link copies are in `derived.input.patch`, which is what `rederiveHeaderLines` reads, so lines reading a header copy are not left stale by the L1 change.
- L1 / ruling 2: every save of a draft re-reads each linked record once (one SELECT per link) and recomputes every formula that reads it; nothing is re-read once posted/issued, so the stored values are the snapshot.
- L3, L4: refusals by name, each with a unit case and control.
- Changed existing tests (`g16-linked-reads-s2` amendment 9, `universal-calculations` weekend rental, the PostgreSQL "later change of the client" case): re-keyed or strengthened, not weakened. The `'10'` -> `'20'` change in the last one is ruling 2 itself.
- `postedRulesFor` caching is effective (the parsed catalog object is stable per frozen payload).

## Integration notes (unchanged from the first review)

Rung 128 to renumber; shared files to regenerate; the new PostgreSQL file is on shard postgres-102 by its header comment (confirm with `regen-shared --check`). Money still cannot be read through a link (refused, loud): with A1's price inputs, decide whether that refusal stays.

## Generic?

What is built stays generic (same `path` term, same member, platform rule keyed on the generic bindings). A1 and A2 must be built the same way: blocks any owner-built record can use, not a fee-note or contract feature.

## Rulings for the owner that look wrong

None new. The lane silently did not act on rulings 1 and 3 and did not say so anywhere (no record change), which is the one thing the orchestrator should know.

## Framing

The template's question fit and found section 0. The larger reasons for REVISE (two required rulings absent, record untouched) are outside its ACCEPT bar, which counts silent defects only; I applied the re-review instruction that made the rulings required.
