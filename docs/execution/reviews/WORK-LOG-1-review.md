**FIX** — one production defect that stamps a wrong kind on a line that can never be changed, plus two small display defects worth fixing in the same pass. The writer, storage, permissions, numbering and replay hold up on reading. I ran no tests, and the customer-exposure paths were not traced (see Not checked).

## Production defects

1. **Two kinds can share one `categoryId`, so an entry is stamped with the wrong kind forever.**
   - `packages/customization/src/work-log.ts:354-360` checks that labels differ and `:373` that each id is the one derived from its label, but nothing checks that the ids differ. Neither `WorkLogRulesSchema` nor `workLogDeclarationProblem` does either, and the composition choice options (`packages/canonical-model/src/schemas.ts:939-948`) carry no uniqueness rule.
   - `slug()` (`packages/customization/src/apply/shared.ts:107-118`) strips everything outside `a-z0-9` and returns `field` when nothing is left.
   - Scenario A: an owner names kinds "Найдено, Сделано, Дальше" (or any CJK, Arabic or Thai names). All three get `…:category.<type>_log_field`.
   - Scenario B: "Follow up, Follow-up", or "Did, Did!".
   - The Task then offers options with the same value, and the writer at `db/migrations/0133_work_log.sql:260` takes the first match. A tech who picks "Сделано" gets a line labelled "Найдено", and slice 1 has no correction.
   - Fix: refuse duplicate `categoryId`s in `applyWorkLog` and at draft in `apps/web/src/customize-screen.ts:98-108`, and ideally in the schema or declaration check so a hand-written release is refused too.
   - This is from reading the code; I did not run it.

2. **Line breaks in an entry are not shown (production, display only).**
   - `apps/web/src/surface-composition.ts:4084-4096` puts the text in `<span class="work-log-body">`, and no style rule for that class exists anywhere in `apps/web`.
   - A three-line entry renders as one run-on paragraph, and the 8-line fold cuts at a point the reader cannot see. The design says newlines are kept (WORK-LOG.md:540).
   - Fix: `white-space: pre-wrap` on `.work-log-body`. The `<details>` inside `<p>` at `:4096` is also invalid nesting.

3. **The section name the owner types is discarded (production, minor).**
   - The form asks "What is the section called?" and stores it in `choices.label` (`customize-screen.ts:530`), inside the revision digest. `applyWorkLog` never writes it anywhere, and `loadWorkLog` hard-codes `'Work log'` (`surface-composition.ts:915`).
   - Fix now, by honouring the label or dropping the question. If a later slice starts honouring it, replayed blocks change their heading.

## Harm list — what held

- **Person only, right company, right permissions:** HUMAN is checked at `0133:189`; the company is read from the record row under lock (`:222`); write, log-read and record-read are checked in SQL in that company before the receipt lookup (`:229-233`).
- **Log readable only with the record:** the query gateway authorises the record's own get for the log read (`semantic-query-gateway.ts:1598-1602`), and SQL checks the log permission and filters on company (`0133:305-314`).
- **Append-only:** statement triggers refuse UPDATE, DELETE and TRUNCATE; RLS is forced; no table grants; no `ALTER DEFAULT PRIVILEGES` exists in the migrations.
- **Numbering race:** the per-record row lock at `:266-269` serialises two techs under read committed, and the time is taken after the lock.
- **Replay:** the key lock comes first and the stored result is returned unchanged. A replay after a revoked permission is refused.
- **Text in trust rows:** none; only ids, kind, category and digests.
- **Customize replay:** the revision digest covers all choices, and derived ids are compared at apply.

## Mechanics

- **Line 4:** run 48146310023 is success on `8b790ddde`, including the shard 71 job. The three later commits are the probe, its revert and the record; every non-docs subtree hash at the tip equals `8b790ddde`.
- **Controls:** run 48146315807 has 19 control jobs green and `work-log-read-company-filter` failed, as the record says. Probe run 48152420798 is red with "a company A reader saw company B entries".
- **Order and ids:** `test:unit` order matches `reachability-producers`. No line reads `CI tier: pending …`. The work-log tests contain no literal UUIDs (they use `randomUUID`).

## Nits

- **Digests are guessable:** `textDigest` is salted with the `entryId` that sits in the same payload (`0133:280-281`), and `input_digest` (`:213`) is unsalted. Anyone who can read the event rows (the staff runtime, and 0036 grants SELECT on `trust_outbox` and `trust_domain_events`) can confirm a short line by guessing. A per-tenant secret would close it.
- **No year on a card:** "Tue 8 Dec, 09:14" matches the design, but a permanent log will span years. "Today, 11:02" from the design is not built.
- **Replay across a release change:** the same key after a new release is activated returns `requestKeyConflict` although the line exists (`:235`). `time_apply` does the same.
- **Multi-company scope:** `workLogReadModel` takes the first company of an array scope (`postgres-provider/src/work-log.ts:278`), so a caller passing two companies can get an empty log for a record in the second.
- **Blank entries:** `btrim` strips spaces only, so a body of only newlines or tabs is stored (`:248`).
- **"Not linked to a worker" mark:** it appears on every card by an unlinked author, even in a block where anyone permitted may write.
- **Viewer name unavailable:** the Task is still offered as "Add log entry as me", which differs from claim 6.
- **Duplicate shard line:** `'corepack pnpm test:postgres:71'` is listed twice at `repository-hygiene.test.ts:901-902`. CI is green; I did not read the assertion that consumes the list.
- **Stale comment:** the reserved-shards comment in `test-reachability.test.ts` does not mention 67, 68 and 70.

## Not checked

- Whether a report, workspace, document template or workflow can bind the log read's `entries` value. The record lists this as owed and untested. The design confirm read argues customer documents are closed by per-field disclosure grants; I did not trace it.
- Whether a record's company can change after entries exist; if it can, older lines disappear from the log.
- The test file's assertions line by line, beyond the control run results.
