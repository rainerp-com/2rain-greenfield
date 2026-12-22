# COMBINED-BUSINESS-1 — Rental, repair and distribution as one published, operated business

Status: Built (merged at 55b8364d0); integrated batch-243 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/COMBINED-BUSINESS-1` from `claude/batch-240` at `3071170a5`. Test and helper files, plus the new PostgreSQL shards wired like postgres-110 (CI matrix, package scripts, matrix script). No engine, web, permission, grant or migration change.

## Today, missing, slice
- Exists: three discovery records build a business through Customize alone: `rental-customize-discovery`, `handyman-discovery` (repair) and `dist-discovery` (their step lists now live unchanged in `test/helpers/{rental,handyman,dist}-discovery-steps.ts`). Each compiles alone; none was published or operated together.
- Missing: proof that the three combine, publish through review and activation, and run a purchase, a sale, a rental and a repair that reconcile.
- Slice: `test/helpers/combined-business.ts` replays every step each discovery test keeps (88 changes: 37 rental, 27 repair, 24 distribution) into one application: 40 → 86 record types, 123 → 265 screens, 176 → 463 operations. Nothing refused. Two owner adaptations where both businesses built an Invoice (`ADAPTED`, gap G01). Packed into 15 publishable changes of at most 16 members.
- Follow-ups: the gap list below.

## The gap list (main deliverable): `test/helpers/combined-business-gaps.ts`
Frozen, asserted by the composing test; each row is observed by the named test.
- G01 compose: no "reuse an existing record type" step merges a second business's Invoice.
- G02 publish: 15 reviewed changes, about a minute of activation each (local 931 s); no block publishes a reviewed set as one release.
- G03 publish: no owner block gives an employee a role over new record types; every step runs as a demo actor.
- G04 purchase: receipt and shipment move stock with no journal; stock accounting and stock accounts are operator steps.
- G05 sale: the first-party customer invoice never reaches the general ledger.
- G06 repair: books started and chart set by the demo manager, not an owner granted that right.
- G07 repair: the part taken moves quantity only, no cost on the job or ledger.
- G08 repair: labour is a typed amount; no hours × rate block.
- G09 repair: the repair business's Job cannot take stock (approval on its lifecycle); repairs use the rental business's repair order.
- G10 rental: no rate-plan binding survives (each was a probe), so the rental bills nothing.
- G11 rental: quote approval asked and decided through the approval service as two demo actors.
- G12 rental: a rented unit is a record, not stock; the fleet never shows in stock on hand.

## Shards (each under 480 s locally)
| File | Does | Local wall |
| --- | --- | --- |
| `unit/combined-business-compose.test.ts` | compose, compile after each of 15 changes, freeze gaps | 85 s |
| `postgres/combined-business-publish-1` (postgres-116) | change 0 from the shipped release | not re-timed |
| `postgres/combined-business-publish-2` (postgres-117) | change 1 | not re-timed |
| `postgres/combined-business-publish-3` (postgres-118) | changes 2-3 | not re-timed |
| `postgres/combined-business-publish-4` (postgres-122) | change 4 | not re-timed |
| `postgres/combined-business-publish-5` (postgres-123) | change 5 | not re-timed |
| `postgres/combined-business-publish-6` (postgres-124) | changes 6-7 | not re-timed |
| `postgres/combined-business-publish-7` (postgres-125) | change 8 | not re-timed |
| `postgres/combined-business-publish-8` (postgres-126) | change 9 | not re-timed |
| `postgres/combined-business-publish-9` (postgres-127) | change 10 | not re-timed |
| `postgres/combined-business-publish-10` (postgres-128) | change 11 | not re-timed |
| `postgres/combined-business-publish-11` (postgres-129) | change 12 | not re-timed |
| `postgres/combined-business-publish-12` (postgres-130) | change 13 | not re-timed |
| `postgres/combined-business-publish-13` (postgres-131) | change 14 | not re-timed |
| `postgres/combined-business-stock` (119) | changes 13-14, purchase 7, sale 3 + invoice, repair job (part 2 off stock, labour 90 + part 25 billed, invoice issued D receivable / C revenue 115.00), reconcile | 270 s |
| `postgres/combined-business-rental` (120) | changes 13-14, quote approved by a second person, accepted, reserved, unit held, confirmed, handed over, returned | 330 s |

Every change is published through the Customize service (draft with the isolated compile, approve, activate) in exactly one shard. A later shard starts from the earlier changes installed as the deployment's application (`installableRelease`, same compiler, install runs release verification) because the whole chain does not fit one shard.

## Controls
`test/evidence/COMBINED-BUSINESS-1.expected-red.json`, killed by the stock shard: a repair slip taking twice the line quantity; a billed line amount off by one cent.

## Gates (lane)
See the final lane message for counts: typecheck, eslint and prettier on touched files, the three moved discovery tests, the composing test, all five PostgreSQL files, expected-red run, `regen-shared --check`.

## Test it yourself
With PostgreSQL (`scripts/dev/fake-docker.sh` on PATH as `docker`):
```
node --import tsx --test test/unit/combined-business-compose.test.ts
node --import tsx --test test/postgres/combined-business-stock.test.ts
node --import tsx --test test/postgres/combined-business-rental.test.ts
```
In plain terms: one company that rents equipment, repairs it and sells parts, built entirely from three owners' Customize changes, buys 7 notebooks, sells 3, fixes a pump using 2 of them, bills 115.00 of labour and parts, and rents an excavator out and back. Stock on hand equals its movements and the ledger balances; what could not be done is the twelve-line list above.

## Decisions
- Composition replays each discovery test's kept steps exactly; a one-member change set is sent as its member (the screen's `timeEntriesChange`).
- Shards after the first start from an installed prefix; disclosed above, not hidden.
- The rental hand-over waits for the booked minute (the booking engine reads the database clock; no clock is replaced).
- The discovery step lists were moved, not edited; their tests keep 57, 55 and 73 passing checks.
- No existing shard had room (most free: 215 s), so the suites were added by hand as postgres-110 was; regen-shared does not create suites. Batch 243 renumbered them (111-115 were taken); batch 244 split publishing into 13 shards.

## Integration (batch 243)

Batch-243 integrator: the test files moved to new shards: publishing 116-118 and 122-131, stock 119, rental 120 (CI matrix, package scripts and matrix script follow). Test-only: no engine, web, grant or migration change.
