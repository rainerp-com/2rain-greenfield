Verdict: REVISE
a5ae6cb30dfd80dfa97350ee5d654747e5a60fe0

Round 2. Read only, nothing was run; only the packet's own changes since b89fcc1b5 (983ce8dee, a5ae6cb30, its record).

## The blocker of round 1 is cured
Weld 6,000.00 and Paint 4,000.00, Job agreed at 10,000.00. "Drop" on Paint: the figures are read before the write (10,000.00 and the ids that count) and after the totals follow (6,000.00), they differ, the whole press is refused, 10,000.00 stands. "Finish": same sum, same ids, it goes. An action that writes 500.00 more on a line, "Set aside" between two kept stages, a linked step and the assistant all pass the same comparison, because both callers of `after.totals` hand `kept` on. "Approve" with a rate its lines read goes through (`rederived`), and "Withdraw" and "Back to quote" work.

## Blockers
**1. The agreed price still changes through records that LINK to the section.** `requireNotKept` (`packages/postgres-provider/src/kept-records.ts`, the filter on `rule.lines`) asks nothing when a record of any other type is written, and `keptFigures` (`module-runtime-interpreter.ts`, `lines.has(total.relationId)`) knows only line tables. A total may add records that link to the section, and the Job may add that total: a total of totals. The compiler allows an inner total over linked records as well as over lines (`packages/canonical-model/src/line-totals.ts`, ROLLUPS-S1: "a total of plain lines or records, one level deep"), and `test/postgres/rollups-nested.test.ts` runs an inner total over a link (a phase under a phase).
Example: the type "Outside work" links to Section; the Section shows the total 4,000.00 of it; the Job's Price adds that total over its Included sections. The Job is Agreed at 4,000.00. Archive the outside work, or edit it to 1,000.00: accepted, the agreed price is 0.00 or 1,000.00, and nobody is told. A new one raises it. A second rule on "Outside work" by its Section does not close it: it is offered only for a type with stages and never for the first stage.
Cure: for a type that a total of the kept record, or a total the linked record takes from it, counts by a link, ask the same question at the result for every write (make, edit, archive, restore, link away and to, move), under the section's lock. If that is too much for this packet: refuse the rule in words when such a total exists, or have the owner and the approver read plainly that these records are not kept. Silence is not possible.

**2. The rule may read another company's record of the same id.** A record id is unique only within a company (primary key: tenant, environment, company, record; `packages/compiler/src/storage.ts`). `read` in `requireNotKept` selects and locks by record id alone and takes the first row; `keptFigures` does the same (`read`, and `loadRawRecord` without a company).
Example: company A's agreed Section and company B's new Section have the same id (the same file imported in both, or a create that names the id). Archive A's Section: if B's row comes first, its stage is New, so nothing is kept, and A's 10,000.00 falls to 0.00. "Drop" passes the same way, because B's figures do not change. B's row is locked meanwhile. This stood in round 0 too; I missed it then.
Cure: pass the company of the write (`editCompany`, or the writer's company on a create) and put it in every one of these reads, for the line, the record and the linked record. Test with one id in two companies, in both orders, and one control.

## For the orchestrator to decide, before the join
- **Work can be stopped by a figure that only shows progress.** A section that shows "Hours done" (a total of its tasks in stage Done, a common design) can not have one task finished while the Job is agreed: 0 becomes 8 hours, refused. An action of a line can not be named, so the only ways out are taking off the total or the rule. The lane built the ruling to the letter and says so in its record. My advice: compare what the linked record takes from the section, and the section's figures except totals the owner marks, or let the owner name line actions as well.
- An edit that leaves every figure alone (a note on a task) is still refused early, as the owner's sentence says ("nobody can edit"). Only actions are judged by their result.

## Checked and right
- New line, edit, archive, restore, fill, import, link away and link to, for the section and its lines: refused before the write. Undo: back to a quote, everything can be changed, 6,000.00 and again 10,000.00.
- A formula whose input sits on another record: a stored value stays as it was saved until the line is written again, and that write is refused.
- Two at once: the line first, then its section FOR NO KEY UPDATE (so the second of two drops reads what the first left), then the Job with NOWAIT, only if a figure changed. Drop before Agree: the Job is agreed at 6,000.00; Agree before Drop: refused.
- Small points of round 1: a refusal names only an action possible from where the record stands, or says there is none; "does not write to the books" is no longer said of moves only posted records make; record in order; readers 217 and 218.
- An app without the rule: no comparison, the same SQL. All 19 controls stand exactly once; `kept-figures-not-compared` takes the net away and `kept-named-action-refused` covers Approve.

## For the join on packet/BATCH-267
- By hand: `refusalForMoveCode` (keep MODULE_RECORD_KEPT and DOCGEN_LINE_INVOICED); the first imports of `semantic-operation-gateway.ts` (keep `CompiledKeptRecords`, take BATCH-265's `readBackWithoutGuardedFields`, drop the old `readBackWithoutItemCosts` if nothing uses it); the lists in `apply/shared.ts`, `change-kinds/index.ts`, `patch.ts`, `targets.ts` (keep both sides); `ci.yml`, `package.json`, `run-matrix.sh`, `AI-COVERAGE.md`, and `part-pairs.json` made anew.
- `declareKeptWhile` and `declareKeptLinks` go into `STAFF_KINDS_AFTER_OWN_REVIEW` (`staff-review-kinds.ts`).
- `MoveTotals.kept` is required: both calls of `after.totals` must hand on `preparation.kept`. No migration here; pack the shards again.
- Read although it merges: `prepareMutationOnClient`, where `requireCollectedUnchanged` and `requireNotKept` stand together, and the two callers of `rederiveLine`.
- If HIRE-RIGHT-1 is in by then: `loadPinnedStorageTarget` and `plainRefusalSentence` need both sides; its reader 215 no longer collides.
