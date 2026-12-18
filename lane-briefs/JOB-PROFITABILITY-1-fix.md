FIX LANE JOB-PROFITABILITY-1. Continue branch packet/JOB-PROFITABILITY-1 from its current tip (git fetch origin; git switch packet/JOB-PROFITABILITY-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L23.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE: this packet was ACCEPTED at ed2d866c7 and is being merged as-is. Do NOT change branch packet/JOB-PROFITABILITY-1. Work on a NEW branch packet/JOB-PROFITABILITY-2 cut from origin/packet/JOB-PROFITABILITY-1 (own record, same rules) and build what the review says is missing: the dimension link carried from owner-built document lines onto journal lines at posting; comparative income statement and balance sheet; a genuine control for the reconciliation to the ledger; one archived or unreadable job must not blank other jobs' panels (show the rest and say what is hidden); the screen must say when margin covers manual journals only. Line 3 status format as usual (no 'review fixes done').

===== REVIEW =====
VERDICT: ACCEPT ed2d866c7f72a3529c6a8c7a17e762cbcf432f1e

Reviewed: origin/packet/JOB-PROFITABILITY-1 at ed2d866c7f72a3529c6a8c7a17e762cbcf432f1e, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected).

Read-only review. You (the fix lane) have not seen it; everything below is an instruction to you. ACCEPT means: no silent defect of medium or higher severity in what was built. It does NOT mean the brief was delivered; see "Scope" first. The record's own line 5 still holds: merge only after the owner approves the rulings.

## Scope (announces itself, but the orchestrator must know)
The brief had three parts. One part of one of them was built.
- Part 1 (a link from owner-built document lines, stored on journal lines at posting): NOT built. No bill, invoice, stock issue or time entry carries the link. Only manual-journal lines can, exactly as before this packet (`declareJournalCostObject`, migrations 0102/0145/0155). No posting code changed.
- Part 2 (profitability per record, reconciling, with drill-down): built, as a wider panel on the record's own page (`north_star_internal.ledger_record_pl` replaced in `db/migrations/0184_ledger_record_profitability.sql`, rendered in `apps/web/src/component-registry.ts:3293-3330`).
- Part 3 (income statement and balance sheet by period, prior-period comparison, dimension filter): NOT built.
Consequence to state on the screen or in the record: "Margin" today is revenue and cost from manual journals only. A job's invoices, bills and cost of sales are absent from it until JOB-PROFITABILITY-2/3 land. An owner reading "Margin" on a project would take it for the job's real margin.

## Migration lines, checked exactly
- `CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text)`: same signature, `STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp`, same as 0102:729. Every relation is schema-qualified.
- `REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO north_star_module_runtime;`: identical to 0102:752-753. No new grant, role or table.
- The five gates ahead of any figure are byte-for-byte those of 0102 (company journal read, active release pointer, catalog type with the exact query, target SQL present, record visible in the company).
- Number 0184 is claimed as "next free"; it will be renumbered at integration. The manifest (`test/evidence/JOB-PROFITABILITY-1.expected-red.json`, entries `jp1-report-ties` and `jp1-company`) names the file by that number and must be renamed with it. No reader rung claimed.

## Silent defects
None of medium or higher severity found. Low ones:

### L1 (low) — the new comparison is close to a tautology
- Where: 0184, the `by_currency` / `from_report` comparison. Both sides are sums over the same `platform.ledger_lines` rows through the same joins; the only real tie to the ledger is the pre-existing balance check inside `platform.ledger_read_cost_object_pl` (0145:421). The record admits no single mutation reds it. Keep it, but do not describe it as an independent reconciliation; and add a direct test that forges a line whose set contains this member but whose account is outside the report's income/expense set, to show the comparison can fire on its own.

### L2 (low) — exact equality on one side, containment on the other
- Where: 0184 `WHERE v->'costObject' = member` against `s.members @> jsonb_build_array(member)`. If the stored member ever gains a key (a signature, a label), the line filter still matches and the report filter stops matching; the result is "withheld" for every record. That fails closed, so it is not silent, but use the same field-wise match (`#>>'{costObject,entityId}'` and `recordId`) that the months query three statements above already uses.

### L3 (low) — entry-level detail is now returned under the lighter of two gates
- Where: 0184 returns entry IDs, entry numbers, account codes and amounts per line. The general-ledger detail read goes through `platform.ledger_report_access` (0106:28), which adds the pinned fence, the current policy epoch and `ledger_company_live`. The record page path checks `ledger_may_read` and the active release only. The permission is the same one, so this is not a wider grant; confirm the released-get gateway already pins fence and epoch before this function runs, and say so in the record.

### L4 (low) — everything is aggregated into one JSON value four times
- Where: 0184 `lines` then four `jsonb_to_recordset(lines)` passes. A record with tens of thousands of lines pays that on every open of its page (on top of the company-wide report, which was already there). Use one CTE; not a correctness issue.

### L5 (low) — `amount bigint` in the recordset casts
- Check `platform.ledger_lines.amount`'s declared type; if it is `numeric`, a very large line raises instead of rendering. Use the column's own type.

## Announce-themselves issues (one line each)
- `db/schema.snapshot.json` was hand-merged (one line taken from a local regeneration); regenerate it at integration.
- `test/architecture/expected-red-live-target.test.ts` `CLASSIFIED` 1229 -> 1234 matches the five new entries; it will collide with every other packet's bump at integration.
- The postings list has no link to the journal entry; "drill-down" is a flat table capped at 200.
- No date filter on the record's figures (all time).
- Declared dimension kinds (ME-3a) still have no Customize change kind; only the single `costObject` dimension is reported.
- The record says "nothing for AI to draft": true only because nothing new is configurable.

## Controls
- `jp1-line-keeps-link`, `jp1-reversal-keeps-link` (mutating 0155) and `jp1-link-immutable` (mutating the 0071 trigger): genuine, and 0155 and 0071 are the live definitions (no later migration replaces `ledger_write_entry` or the trigger). They prove protections that existed before this packet; no new code depends on them being re-proved, but they are honest.
- `jp1-link-immutable` relies on `assert.rejects` with a message; make sure the manifest's `expected` matches node's "Missing expected rejection" text, not the validator, or the control certifies the wrong reason.
- `jp1-company`: genuine. The forged other-company line (triggers off) is excluded by the company predicate; with the predicate removed the result changes (to "withheld", through the comparison), which is the red the test asserts.
- `jp1-report-ties`: NOT a control of the comparison it names. It removes the record filter; both assertions carry the same message, and it goes red whether or not `IF NOT reconciled` exists. The comparison has no control of its own (see L1). Rename the claim to "only this record's lines are read" or add the L1 test and a control that removes `IF NOT reconciled`.

## Rulings for the owner that look wrong or incomplete
- Ruling 4 ("if any linked record in the company is unreadable to the viewer or archived, show Breakdown unavailable"): this is company-wide, not per record. `ledger_cost_target_sql` (0102:45) requires `archived_at IS NULL`, and `ledger_read_cost_object_pl` returns "withheld" for the whole company when any one member has no label. Archiving one finished job that has postings blanks the profitability panel of every other job in the company, and a viewer who cannot read one job type loses all of them. That was tolerable for a rarely used company report; it is wrong for a per-job page that is the point of this packet. Recommended instead: the record page needs only its own record readable; other members are irrelevant to it. Put this to the owner as a change, not as "unchanged".
- Missing ruling: that "Margin" excludes everything not posted by a manual journal (see Scope). The owner should approve showing a margin that incomplete, or the panel should say "from journals only".
- Rulings 1, 2, 3, 5, 6 read correctly against the code.

## Generic?
What was built is generic (any owner-declared cost-object type, no record type named in runtime code) but it is a read on an existing capability, not the new capability the brief asked for.

## Framing
The review question did not steer the verdict. It does under-weight the main fact here: the packet is safe mostly because it changes no posting path, which is also why two thirds of the brief are missing.
