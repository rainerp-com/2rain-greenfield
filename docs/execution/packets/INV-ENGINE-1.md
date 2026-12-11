# INV-ENGINE-1 — the pure costing engine: moving average, FIFO layers, WIP, exact to the cent and the unit

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
P1 of INV-VALUATION (`docs/design-notes/INV-VALUATION.md` on `origin/packet/INV-VALUATION-DESIGN`, amendments 1-8 of
`docs/execution/reviews/INV-VALUATION-DESIGN-design-read.md`). Base `origin/packet/TRAIN-3` `5ea65f0f`. New files only
(amendment 6); no SQL, no migration, no kernel call yet (P4A swaps `freezeStockCosts` onto it). No §4 Critical path
touched; classified Critical (stock value) by the charter. Stops: none.

## Claims

1. Moving average relieves `q × V / Q` per pool `(company, item, currency)` across locations (D2), rounded once per
   document and currency, half up on magnitude, residual by largest remainder then row ID (I6).
2. A document that leaves a pool or FIFO layer at zero quantity hands over exactly its remaining cents, before the rest
   is rounded; no bucket ever gives more than it holds (I3, I5).
3. FIFO consumes the oldest remaining layer, of the lot or serial issued when the line names one (D3); each consumption
   is stored per layer and a layer's balance is the sum of its consumptions (I5).
4. A mirror negates the original's stored components and consumptions exactly and restores the same layers (I11); an
   original is mirrored once; a FIFO receipt whose layer is part-consumed cannot be reversed (amendment 7).
5. Unknown cost is unvalued quantity, never zero; an issue touching it is `partial`/`unknown` and the document holds.
6. Once only: a movement already holding a fact is refused (`COST_MOVEMENT_REPLAYED`), however it is re-presented.
7. The stock lock: the engine values only pools whose company-wide lock (`poolLockKey(company, item)`, no location)
   the caller declares held, only for its own company, and only after the pool's last stored position.
8. The committed book is the replay of its stored facts (`replayCostBook`), never the unrounded scratch; earlier facts
   never change (I12).
9. WIP: completion relieves `W × q / (N − C)`, the last completion or close takes all of W; the finished inflow and the
   WIP relief are one integer (I7); WIP never goes negative; completion at zero WIP, a replayed step, a closed record
   and a missing WIP lock are refused; an incomplete or mixed-currency pool holds.

## Decisions

- Pure library in `packages/domain/src/inventory/costing/` (no I/O; PRESS003-005 clean). Not an engines-manifest row:
  rule 16 polices engine names in generic code and `packages/domain/src` is outside name-law scope (amendment 6).
- Negative stock is never valued: an issue beyond the pool refuses `COST_POOL_INSUFFICIENT` (interim, amendment 18).
- Inflows are valued per line (half up); reliefs once per document/currency, as X9-S3.
- Partial returns are out of P1: a mirror is whole (X9-S3 mirror rule); P4A owns any proportional return.
- Transfers (I9) are not engine input: pools are company-wide, so a transfer never reaches it (P4B proves I9 in SQL).
- Property seeds bounded to 60 × 14 documents per method; the two files run in ~0.5 s (amendment 8).

## Controls (`test/evidence/INV-ENGINE-1.expected-red.json`, 19/19 reproduced and restored)

ie1-half-up→1 · ie1-last-unit→2 · ie1-layer-capacity→2 · ie1-fifo-oldest→3 · ie1-lot-layer→3 · ie1-mirror-layers→4 ·
ie1-mirror-once→4 · ie1-part-consumed→4 · ie1-unknown-not-zero→5 · ie1-once-only→6 · ie1-pool-lock→7 ·
ie1-company-wall→7 · ie1-append-order→7 · ie1-book-replay→8 · ie1-wip-remaining→9 · ie1-wip-negative→9 ·
ie1-wip-zero→9 · ie1-wip-once→9 · ie1-wip-lock→9. No SQL, so the bound-`$n` rule has nothing to bind.

## Gates

typecheck, eslint, prettier: green. `test:unit`: 1465 pass; 21 failed only because the container clone was
shallow (`git show 7900ebd0` absent); after `git fetch --unshallow` those 10 files ran 208/208 green.
rental-customize-discovery green under the unchanged 90 s step limit. `regen-shared --check` current;
`expected-red validate` OK. PostgreSQL: no PostgreSQL file, migration or SQL in this packet, so none run, no schema
snapshot and no shard-budget change owed. Architecture: hygiene and press-law green; the matrix-lock control needs
docker, not in this sandbox. Full CI: pending (rides a train). No PR opened.

## Test it yourself

```
node --import tsx --test test/unit/inventory-costing.test.ts test/unit/inventory-costing-property.test.ts
#   28 pass: 40.01/4 → 1000,1000,1001,1000; FIFO 10@8 + 5@11 ship 12 → 102.00, 3 @ 11.00 left;
#   WO-7 → WIP 0.00, trailer 481.00; 100.00/3 → 33.33, 33.34, 33.33; engine = oracle on 1680 documents
node test/helpers/expected-red.mjs run ie1-fifo-oldest   # MUTATION_RED … 1 killed, then restored
```

## Filed

- P4A: point `freezeStockCosts` at the engine and delete its fraction/allocator copy; fold `replayInventoryValue` (P12).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-ENGINE-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"b00af959014fbcb1a4adc364d86197c0ce7fd21c",
"changedPaths":["package.json","packages/domain/src/inventory/costing/allocate.ts","packages/domain/src/inventory/costing/engine.ts","packages/domain/src/inventory/costing/index.ts","packages/domain/src/inventory/costing/rational.ts","packages/domain/src/inventory/costing/wip.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INV-ENGINE-1.expected-red.json","test/helpers/costing-oracle.ts","test/helpers/reachability-producers.ts","test/unit/inventory-costing-property.test.ts","test/unit/inventory-costing.test.ts"],
"symbols":[{"path":"packages/domain/src/inventory/costing/engine.ts","name":"applyCostDocument"},{"path":"packages/domain/src/inventory/costing/engine.ts","name":"replayCostBook"},{"path":"packages/domain/src/inventory/costing/allocate.ts","name":"allocateRelief"},{"path":"packages/domain/src/inventory/costing/wip.ts","name":"applyWipStep"}]}
```
