# OWN-NAMES-1 — no sentence names a record to somebody who sees only their own

Status: CODE FINAL (independent read owed: rights)
CI tier: pull request
Branch `packet/OWN-NAMES-1` from main `5d5a975dd`. Critical: rights (what a person may not see). No migration, grant or right.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** No block is added. The waits and refusals every record type has are cured in the one place that names records; the proof is on "Jobs", a made-up type.

## What was found, shown first
Ana sees every job; Ben's role sees only the jobs that name him. Seen on main `5d5a975dd`:
1. **Linked records: it happens.** A job can belong to a main job. Ben was told the name and the stage of Ana's job in three refusals ("Jobs Secret part is Open", "Jobs Secret main is Open, not Done", "Main job Secret client names ..."). A fourth, "stays as it was agreed", told only the stage.
2. **Who has it: it does not happen.** A type with a step that takes a record cannot be kept to a role's own records. Customize refuses the two together, in either order, and the compiler asks the same (`ownRecordsProblem`).
3. **Already opened: it does not happen**, by the same wall. A test holds 2 and 3; both sentences go through the cured place all the same.

## The cure
- **One place**: `told` of `recordNames`. It answers only for records of a type the person may read, in this company, and that are theirs where their role sees only its own (`ownRecordsFor`, the very condition of every list). `title` and `isTheirs` ask it. Rights unknown or failed: nothing is named.
- **Through it now**: linked records and their stages, the refusal of a rule on a linked record, holders, already opened, records that name a piece, unpaid bills. "Stays as agreed" asks by the same condition (`grant.isTheirs`).
- **Some theirs, some not**: theirs are named, then "and there is more that you cannot see", without a number.
- **Figures of all bills** are told only to who sees every bill (`onlyTheirs`, `wholeReads`).

## What it costs
One question for each record type in a list, never one for each name; before, each name was one. Where a role of the company sees only its own records, one more question of the person's rights for each such type; elsewhere none. For such a person up to 500 linked records are looked at, instead of three.

## Every other caller
Two readers went through the readers and the writers of `postgres-provider`. `test/architecture/record-names.test.ts` lists every statement that reads a name, number or label of a record, with the reason it may; a new one is red. It sees the usual column words (`AS title`, `name`, `label`, `number`, `host_name`), not a name read under another word. The reasons:
- It asks whose the record is, or reads by the person's own read (12 files), or it is the pressed record and its own lines (5).
- Billing, stock, counting and other engines (36 files) ask only for the type. No type with such a part can be kept to own records, so nobody is told too much today. **If that wall is ever lowered, these are open**: `ordered-for-read`, `buying-orders`, `unbilled-lines-read`, `meter-readings`, `structure-guard`, `prepared-bills`, `line-stock-*`, `docgen-*`, `billed-stands`, `press-steps`.
- Pages and the assistant name records by the person's own read, so they were right already.

## Filed
- Merging two records says how many records of a type stand in the way, others' too, without naming them. The code says so on purpose ("only counted"); left.
- "It was made of this piece, and X still names it" is cured by the shared place. Its older tests are green; no test of its own with a restricted type.
- BILL-FIRST-1 brings `ownAmong` and `isTheirs` with the same names and meaning. At the join keep this branch's `recordNames`; its `noOtherFact` works on it as it is.

## Proof
- `own-names.test.ts` 6 of 6; on main's code the four linked parts are red.
- PostgreSQL, 35 older files, all green: role-reads (2), record-facts (3), guard-move, kept (4), links-agree, sell-home (3), booking-edges (5), open-already-takes-over, credit-limit (4), parts-settled, going-out (3), made-unit (3), returned-unit-holds, collected-unit, one-order-every-bill, link-start-rights.
- 48 unit, compiler and integration files that name a changed file: 853 of 853. Types, ESLint, `regen-shared --check`, boundaries and `check-expected-red.sh` are green.
- Architecture: 512 of 518. The six need a real Docker or a user who is not root: `dependency-boundaries` 17, 18, 19 (the planted container and lock tests), `repository-hygiene` 10, `test-lock-observability` 8 and 20.
- Not run: `check:language-coverage` (it wants the reachability run of CI; no language changed), the browser tests, the full suite.
- Controls, red and restored: `own-names-namer-asks-the-type-alone`, `own-names-agreed-tells-the-stage`; and four older ones pointed at the lines as they are now: `be-booking-named-to-a-stranger`, `facts-many-counted-for-a-stranger`, `going-out-figures-only-to-readers`, `sh-other-company-named`.

## Test it yourself
1. In Customize add "Main job" to a record type of your own, a link to the same type, and let Finish wait until every job that belongs to it is Done.
2. Give a role "only their own" of that type. Make a job for that person, and one under it for somebody else.
3. Sign in as that person and press Finish: it says that the job waits for something you cannot see. As the owner you read which job it is.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWN-NAMES-1", "base": "5d5a975ddf9fc825af321c7c907938ec708c187b", "head": "524ebae2954a9d9e9dd8121e084aebbd4d65dd13", "changedPaths": [".github/workflows/ci.yml", "package.json", "packages/canonical-model/src/move-condition.ts", "packages/postgres-provider/src/bills-paid-fact.ts", "packages/postgres-provider/src/going-out.ts", "packages/postgres-provider/src/kept-records.ts", "packages/postgres-provider/src/linked-record-facts.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/quantity-mutation.ts", "packages/postgres-provider/src/record-facts.ts", "scripts/run-matrix.sh", "test/architecture/record-names.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-EDGES-1.expected-red.json", "test/evidence/FACTS-1.expected-red.json", "test/evidence/GOING-OUT-1.expected-red.json", "test/evidence/OWN-NAMES-1.expected-red.json", "test/evidence/SELL-HOME-1.expected-red.json", "test/helpers/own-names-fixture.ts", "test/postgres/credit-limit-together.test.ts", "test/postgres/own-names.test.ts", "test/postgres/parts-settled.test.ts", "test/postgres/sell-home.test.ts", "test/unit/entered-units.test.ts", "test/unit/record-fact-values.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "recordNames"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "takeReads"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "wholeReads"}]}
```
