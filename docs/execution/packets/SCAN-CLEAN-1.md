# SCAN-CLEAN-1: seven high code-scan alerts of batch 270

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51888075373

Today: `canonical-model/src/linear-text.ts` (HARDEN-1) already has the linear `withoutTrailing`.
Missing: three flagged places still used `/0+$/u`. Slice: they use the helper; no new helper.
Base `packet/BATCH-270L` (eee281047). No migration, grant, id, message or SQL change; `apps/web/src` untouched.

## The three places, and what bounds their text
- `buying-orders.ts` `exactDecimal`: digits of a computed BigInt, cut to 30 characters first. Bounded.
- `docgen-capability-executor.ts` `inputValue`: a stored cell being copied. Bounded by its column type.
- `open-item-capability-executor.ts` `units`: stored amounts, and `args.total`, `line.amount` from a press.
  No bound of its own; the HTTP bodies stop at 64 KiB (app server) and 32 KiB (assistant).

No further place was changed: none found that reads text nothing bounds (imports: 16 KiB a cell;
file cells: 32,767 characters; stored numbers: column type; HTTP bodies: capped).

## Other alerts
- SHA-1 in `uuidV5` (`linked-step-runner.ts`): unchanged, one sentence added: a stored name, not a secret
  or signature. For the orchestrator to dismiss.
- Test helpers (`buying-orders-pages.ts`, `role-choices.test.ts`): `&amp;` decoded last; script and style
  tags matched without regard to case, closing tag may hold spaces.

## Gates
- typecheck, eslint and prettier on touched files, `regen-shared --check`, expected-red validate.
- Unit: `linear-text`, `declare-buying-orders-customize`: 15 of 15.
- PostgreSQL, 16 files, 191 pass, 0 fail or skip: `role-choices`, `buying-orders` (4), `docgen-bill`,
  `docgen-raise`, `open-items`, `open-item-*` (8, not the carry-in ones).
- No expected-red control: owner's ruling of 25 December, lane note on this branch. No older control changed.

## Follow-up (done at the join, BATCH-273)
- `module-runtime-interpreter.ts` `validateMutationInput` (priced values) still uses `/0+$/u` on a request
  value. Only the HTTP cap bounds it: 64 KiB of zeros then a 1 took 1.4 s here. Same helper would fix it.

## Not verified
- Full CI. The code scan was not rerun: whether it accepts the test-helper patterns is seen on the batch.

## Test it yourself
`node --import tsx --test test/unit/linear-text.test.ts`: all pass, including 200,000 zeros at once.
In the app nothing should look different: order proposals, raised documents and payments show the same amounts.
