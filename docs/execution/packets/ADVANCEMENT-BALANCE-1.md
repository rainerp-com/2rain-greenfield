# ADVANCEMENT-BALANCE-1 — Run the two rollback checks in the less busy installation job

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49108055234

## Claims

Move the two profile and source rollback cases out of the crowded release advancement job while keeping their exact checks and separate PostgreSQL databases.

## Decisions

The [advancement run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49103553872/job/151047049948) timed out with the last staff publication case still running. Its two rollback cases used about six minutes together. The [relation installation job](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49103553872/job/151047049678) used about twelve minutes. Keep the existing 30-minute job limits and move both cases together.

## Slices

The original advancement file retains the forward and reverse journeys. The new rollback file runs the two independent edge checks under the existing installation producer.

## Controls

Concatenating the four test bodies reproduces all 20,278 characters of the original section. The existing assertions distinguish profile-only refusal and a source-changing rollback. No timeout, case or cleanup was removed.

## Gates

Astra accepted `fc9516e51`. Both tagged files appeared once in their respective producer arguments. Prettier and ESLint passed. The hosted run checks execution and receipts.

## Test it yourself

Run `pnpm test:postgres:composed-relation-install && pnpm test:postgres:composed-advancement`.

## Filed

Runner speed varies. The observed durations are from a single full run.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ADVANCEMENT-BALANCE-1","base":"9ac01fe4ea56c4befba141d5c35d0bd3f4b77527","head":"fc9516e5182a7f3c1b7fbdb2016d050bb0772ce0","changedPaths":["test/postgres/composed-application-advancement.test.ts","test/postgres/composed-application-rollback-edges.test.ts"],"symbols":[]}
```
