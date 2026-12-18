FIX LANE POSTING-RULES-1. Continue branch packet/POSTING-RULES-1 from its current tip (git fetch origin; git switch packet/POSTING-RULES-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L30.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
IMPORTANT: the reviewer found NOTHING POSTS: nothing calls the planner. After fixing the listed holes, FINISH the capability on the same branch: on the named step of an owner-built document the posting kernel (still the only writer of journal rows) writes the balanced entry the approved rule plans, in the same transaction as the step, replay-safe with a key that changes when lines or date change, mirrored reversal on the reverse step, closed periods refused, party/dimension links checked for same company and for the right party kind; a type with a rule keeps working open-item posting; a member removes or replaces a rule through the same approval path. Prove it in a PostgreSQL test on an owner-built record with controls. ORCHESTRATOR RULINGS (owner delegated; record them under 'Rulings for the owner' as taken): (1) a rule may not post to retained earnings or any system-controlled account role; posting to a cash/bank role is allowed only with an explicit preview line naming it; (2) a reversal is dated on the original day when that period is open, otherwise on the reversal day in the current open period, never into a closed period; (3) a negative computed amount is refused with a readable message, never flipped to the other side; (4) posting is per named step, not state-held.

===== REVIEW =====
VERDICT: REVISE 6b8f6d602cc59791e675c8c19c347102ac0780eb

Reviewed: origin/packet/POSTING-RULES-1 at 6b8f6d602cc59791e675c8c19c347102ac0780eb, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). The record's claim block names head 8e62991a; the only commit after it is the record and manifest commit itself, so the code reviewed is the same.

Read-only review. You (the fix lane) have not seen it; everything below is an instruction to you. Line numbers are at the tip above.

## What this packet is, in one paragraph

It adds the `postingRules` key, a compile-time proof, the `addPostingRule` Customize member, the same kind in the AI drafter, and a pure planner (`planPostingRuleEntry`) that is called only by its own unit test. Nothing in packages/, apps/ or db/ calls the planner, the preview or `holdPosted`. No journal row is ever written because of a rule. The posting kernel is untouched, so "kernel stays the only writer" holds trivially. Replay safety, closed-period refusal, mirrored reversal and company scope are proved only against `held` and `books` objects that the test itself builds; nothing reads them from the database.

## Silent defects (fix these)

### D1 (high) — an approved, activated rule posts nothing, and nothing says so
- Where: `packages/compiler/src/document-posting-admission.ts:525-529` (rule proved, "binds nothing into a release"); `packages/customization/src/ai-draft-kinds.ts:374-378` (guidance: "Make a listed record type post to the books while it is in chosen lifecycle states"); `apps/web/src/customize-screen.ts` `describe()` has no case for `addPostingRule`, so the review list shows the raw `addPostingRule (<patchId>)`; `test/agent/build-eval.ts:1511-1535` scores PR01 as behaviour-correct from the patch text alone.
- Scenario: the owner asks the assistant "when a deposit is forfeited, book the kept amount to other income". The drafter returns `addPostingRule`, the candidate compiles, an independent approver approves, the release activates. A deposit moves to Forfeited. No journal entry exists, no refusal, no held outcome, no notice. The books are short by every such document, silently. Worse: `packages/customization/src/targets.ts:1296`, `packages/canonical-model/src/open-item.ts:779` and `apply/open-item-posting.ts:234` now treat that type as "already posts", so the working open-item posting can no longer be declared on it, and there is no member to remove a rule (`endPostingRule` is unbuilt).
- Fix expected, one of:
  (a) build the kernel admission in this packet (the record's "slice 2"): catalog projection, a locked SQL plan that reads the document, resolves roles from `platform.ledger_account_bindings`, reads the held position from `ledger_lines`, and calls `ledger_write_entry` inside the transition's transaction; or
  (b) until that exists, make it impossible for a release carrying `postingRules` to be verified or activated: a named refusal (for example `postingRule.notYetPosting`) at release verification, with a plain sentence on the review card, and remove `addPostingRule` from `DRAFTER_KINDS` and from PR01's "behaviour" score. The record says a compile-time refusal broke "every kind replays and compiles"; put the refusal at verification or activation instead, and add an expected-red control that removes it.
  Do not leave the state "accepted and inert".

### D2 (medium) — the replay key cannot tell two different postings of one document apart
- Where: `packages/canonical-model/src/posting-rule.ts:649-663` (`requestKey` = company, type, record, `document.revision`, rule, rule version) and `:354-355` ("the header revision").
- Scenario: docs/architecture/posting-kernel-guarantees.md states "Lines can change without advancing the header revision". A cost transfer is Approved with lines totalling 300 (posted, key K). A line is edited to 350 while Approved; the header revision is unchanged. The planner correctly plans the +50 difference but under the same key K. The kernel's key backstop then treats it as a replay of the first posting and drops it (or returns the first receipt). Books stay at 300 against a document of 350.
- Fix: derive the key from what is being posted, not only the header version: include the digest of the planned lines (or a line-set revision read under the lock). A true replay still plans nothing because the difference from held is empty; a raced duplicate still collides. Add a test: same header revision, changed line, the two requests have different keys; and a control that removes the added component.

### D3 (medium) — party and dimension links are not proved to stay inside the company, and the party is not proved to be a customer or supplier
- Where: `posting-rule.ts:280-291` (party: only many-to-one, reference, required, stored) and `:322-334` (dimension: stored and a declared target). Neither calls `context.companyScopedRelation`; nothing checks the party target's family. Compare the existing engine: `packages/canonical-model/src/document-posting.ts:343, 364, 387, 444-448`, which checks both.
- Scenario 1: `partyRelation` points at a record type that is tenant-shared or owned by another company (or at any non-party type such as a vehicle). A rule with a `receivable` leg compiles; at posting the subledger line names a record that is not a customer of this company, so a receivable is recorded against another company's party or against something that is not a party at all.
- Scenario 2: one `partyRelation` serves every `openItem` leg, so a rule with a `receivable` leg (customer subledger) and a `payable` leg (supplier subledger) compiles and puts the same record in both subledgers.
- Fix: require `companyScopedRelation(party)` and `companyScopedRelation(dimension link)` (allowing a tenant-shared dimension kind only the way `ledgerDimensions` already does), require the party target's family to match the leg's subledger (customer or supplier) through `context.targetFamily`, and refuse a rule whose `openItem` legs need two different subledgers from one party link. Add one refused case per check to the compile test.

### D4 (medium) — editing the date while posted silently leaves the entry in the old period
- Where: `posting-rule.ts:612-641`. The difference is computed on accounts, amounts, party and dimension only; the date is not part of the held position.
- Scenario: a document is posted on 2026-11-30. While still in the posted state its date field is changed to 2026-12-05. The plan is `nothing`. The journal stays in November; the document says December; period reports disagree with the document with no refusal.
- Fix: carry the held entry date(s) in `HeldPosition`; when the document date differs from the held date and the held position is not empty, either refuse (`dateChanged`, like `currencyChanged` at :510) or plan the mirror on the old date plus a fresh posting on the new one. Pick refuse unless the record argues otherwise.

### D5 (low, needs a ruling, not code) — the mirror is dated on the document's own date
- Where: `posting-rule.ts:645-648, 670`. Leaving the posted states plans the mirror at `document.date`; if that day is now closed the reversal is refused (`closedPeriod`), so a document posted in a closed month can never be un-posted, and there is no "reverse today" path. The mirror is also emitted as kind `posting`, not the kernel's `reversal` with `original_entry`, so the kernel's own mirror check (copy of stored dimension sets by line number) is not what guarantees exactness. State this as an owner ruling in the record (recommended: reverse on the current open day and link to the original through the kernel's reversal kind).

### D6 (low) — negative amounts flip sides
- Where: `posting-rule.ts:541-556`. A negative "Kept" on a forfeiture credits customer deposits with an open item and debits income. Nothing requires the field to be non-negative. Either refuse negative source amounts in slice 1, or list it as an owner ruling.

### D7 (low) — the role allow-list is a money ruling made without the owner
- Where: `posting-rule.ts:58-94`. A rule may post directly to `cash`, `undeposited_funds`, `retained_earnings`, `currency_clearing`, `rounding_difference`, `receivable` and `payable`. Cash and bank movements outside the payment path, and retained earnings outside year-end close, are decisions for the owner. Add a "Rulings for the owner" section to the record; recommended default: leave out cash, undeposited funds, retained earnings, currency clearing and rounding difference until asked for.

## Announce-themselves issues (one line each)
- No Customize screen form and no review-card rendering of the legs; an approver sees `addPostingRule (<id>)` and cannot read debit/credit roles before approving a money rule (add a `describe()` case and a legs table).
- `ai-draft.ts` lists no targets for the kind (state IDs, eligible types, party links), so only the scripted model can draft it; a real model has nothing to name.
- "Preview of the journal before confirmation" exists only as a pure function with no caller.
- "Open-item creation as an option" is a boolean on a leg; no open item is created.
- More than 200 planned lines refuses (`lineCount`); a document with more than 200 lines on a per-line leg cannot post.
- `amountOf` reports any non-decimal text as `fractionalMinorUnit` (wrong name, still a refusal).
- The brief asked for an event per named step; the packet chose "position held while in states". That is a defensible ADR-0093 reading but must be an owner ruling, not a lane decision.
- Record line 5 has no "Merge: only after owner approves" line and no rulings section although it made money rulings (D5, D6, D7, step-versus-state).

## Controls
All four mutate real planner or proof lines and the named tests do go red on them:
- `posting-rule-unbalanced-admitted`: genuine for the compile and apply proof.
- `posting-rule-foreign-company-account`: genuine only for the in-memory filter at `:515-517`; in production the company filter will be a SQL read that does not exist yet.
- `posting-rule-replay-posts-twice` and `posting-rule-reversal-not-mirror`: genuine for the arithmetic, but `held` is handed in by the test. They certify nothing about replay or reversal against the real ledger, and none of them touches the request key (D2).
- Missing: no control for closed-period refusal, for the role allow-list, for the party or dimension company scope, or for "a release with a rule cannot activate while nothing posts" (D1).

## No test, control or limit was weakened
The moved early return in `document-posting-admission.ts` (old line 416) changes nothing for releases with no declarations: the two checks it now runs first are both guarded by `costObjects &&` / `dimensions &&`. Test-list edits are additive. No migration, grant or permission.

## Generic?
Yes in shape: any owner-built company-owned type, roles not accounts, same member for Customize and the drafter. Not yet a capability: it has no runtime.

## Framing
The review question did not steer the verdict: the blocking finding (D1) is a lost posting in the plain sense, visible from the record's own "binds nothing into a release" line.
