# SDG-S13c — a record raises one of its own type (a job raises its return visit), once, never in a chain

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)

Tier **Critical** (records and permissions; design note `SERVICE-DIST-GAPS.md` §3 S13c, A4). Base `origin/main` `aae9fe1a0`;
branch `packet/SDG-S13c`. No migration, no reader rung, no Critical-pathspec file (AGENTS §4). Stops: none.

**For a shop owner:** a Job can carry a "Raise return visit" button that creates one more Job linked back to it through the
Job's own "Return of" link. It works once per job; the return visit cannot raise another one ("raise the next one from the
original"); only someone who may create Jobs may press it.

## Claims
1. `documentGenerationProblem` admits source = target for `create`, refusing a same-type button that is not `repeat: 'once'`
   ("A Job that raises another Job raises it once; choose Once.") — at Customize apply and compile (same binder, D11).
2. The back link of a same-type button must be an active, OPTIONAL reference of the type to itself; otherwise "Choose an
   optional link on Job to Job, so the new Job points back to the one it came from." Other `create` rules are unchanged.
3. Once per source: the existing generation key + "already raised" read works with one table for source and target; a
   second press is refused and raises nothing (PostgreSQL).
4. No chain: under the same advisory key and after the revision check, the executor reads the SOURCE's back-link column;
   set ⇒ "Raise return visit: this record was raised from another; raise the next one from the original." (PostgreSQL).
5. Permission unchanged: the button's grant is a copy of the Job create grant (unit), and a person without the Job create
   grant (so without its copy) is refused by the gateway and nothing is raised (PostgreSQL).

## Decisions (one line each)
- No-chain is read under the generation key in the create's transaction (not in the pre-read), so it sees the committed back link.
- The no-chain test reads the source's own back link only: a person who later edits or clears that link on a record has
  changed the record, and the bound follows the stored link (filed below).
- Form: no Customize screen form for `declareDocumentGeneration` exists on main (the screen only names the patch in the change
  list; CUSTOMIZE-FORMS-1/2 not merged). Drafter: the entry is deferred to X5-DOCGEN slice 4 (`ai-draft-kinds.ts`); this slice
  adds the same-type rule to the drafter's authoring rule (`authoring-rules.ts`) and to the deferral's catalog requirement
  (list the source type itself when it has an optional self-link, offered with Once only). No new form or catalog built.
- Assistant (A20): it may press the button as the signed-in person under the same grants; no setting exists to extend, none built.
- S17 (repeat and due, not built) may not drive a same-type raise; its design must keep claim 4.
- PostgreSQL scenes extend `test/postgres/docgen-raise.test.ts` (shard postgres-61 alone; local run 283 s with the new scenes,
  estimate 360 s kept, budget 480 s); no new test file, so no registration churn.

## Discovery steps flipped (recorded, tests not on main)
H29 (handyman return visit) and L68 (logistics return trip): `cannot raise itself` → accepted, compiles.

## Controls (`test/evidence/SDG-S13c.expected-red.json`, 5)
- `s13c-once-apply` → claim 1 (unit; dies on "a same-type raise on every press").
- `s13c-optional-link` → claim 2 (unit; dies on "a same-type raise through a required link to itself").
- `s13c-second-press` → claim 3 (PostgreSQL; "S13c: a second same-type press must refuse while the return visit links back").
- `s13c-no-chain` → claim 4 (PostgreSQL; "S13c: a return visit must not raise a return visit of its own").
- `s13c-create-grant` → claim 5 (PostgreSQL; the button checks the Job update grant instead: "S13c: a person without the job
  create grant must be refused").
Reproduced locally (`expected-red.mjs run`, committed clean tree, all `MUTATION_RED`, tree restored): 2 unit, 3 PostgreSQL
(fake-docker recipe). The create-grant mutation also kills X5-DOCGEN-1's C4 scene; the entry declares both kills.

## Gates
- Local (Node 22.23.5): `pnpm typecheck` clean; eslint and prettier clean on changed files; `test:unit` 1416/1416;
  `docgen-customize` 11/11; PostgreSQL `docgen-raise` 16/16 (283 s); `rental-customize-discovery` 51/51 (unchanged limit).
- Red first: on `origin/main` the return-visit button is refused ("Choose another record type to create; Job cannot raise itself.").
- Full CI: pending (integration train); `scripts/check-records.sh` raises only the expected pending-tier warning.

## Test it yourself
1. `node --import tsx --test test/unit/docgen-customize.test.ts` (under a minute): 11 pass; the test "SDG-S13c: a job raises
   its return visit once…" shows the accepted button compiling and the three refusal sentences.
2. With PostgreSQL (`PATH=/tmp/fakebin:$PATH` with `scripts/dev/fake-docker.sh` as `docker`, or Docker):
   `node --import tsx --test test/postgres/docgen-raise.test.ts` (~5 min): 16 pass; the four `SDG-S13c:` scenes show JOB-7
   raising one return visit, a second press refused, the return visit refusing to raise another, and a person without the
   Job create grant refused.

## Filed
- X5-DOCGEN-2 (not merged) also edits `packages/canonical-model/src/document-generation.ts`: whichever merges second re-merges
  (no overlap in meaning; that slice is the `bill` target).
- The back link of a raised record is an ordinary optional link: if a later screen lets a person clear it, that record could
  raise again; S4-style link editing (LINK-SET-LATER) should treat a generation back link as button-owned.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SDG-S13c","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"7c9231faea1752b7979f40d346b960c7cd87f131","changedPaths":["docs/execution/packets/SDG-S13c.md","packages/canonical-model/src/document-generation.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/authoring-rules.ts","packages/postgres-provider/src/docgen-capability-executor.ts","test/evidence/SDG-S13c.expected-red.json","test/helpers/docgen-fixture.ts","test/postgres/docgen-raise.test.ts","test/unit/docgen-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/document-generation.ts","name":"documentGenerationProblem"},{"path":"packages/postgres-provider/src/docgen-capability-executor.ts","name":"docgenExecutor"}]}
```
