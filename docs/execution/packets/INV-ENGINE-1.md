# INV-ENGINE-1 — the pure costing engine: moving average, FIFO layers, WIP, exact to the cent and the unit

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48844789712
P1 of INV-VALUATION (`docs/design-notes/INV-VALUATION.md` on `origin/packet/INV-VALUATION-DESIGN`, amendments 1-8 of
`docs/execution/reviews/INV-VALUATION-DESIGN-design-read.md`). Base `origin/packet/TRAIN-3` `5ea65f0f`. New files only
(amendment 6); no SQL, no migration, no kernel call yet (P4A swaps `freezeStockCosts` onto it). No §4 Critical path
touched; Critical (stock value) by charter. Stops: none. Fix round 2026-12-11 per the ruling in `reviews/INV-ENGINE-1-review.md`: F1-7, F9 fixed, each tested and controlled; F8 filed.

## Claims

1. Moving average relieves `q × V / Q` per pool `(company, item, currency)` across locations (D2), rounded once per
   document and currency, half up on magnitude, residual by largest remainder then row ID (I6).
2. A document that leaves a pool or FIFO layer at zero quantity hands over exactly its remaining cents, before the rest
   is rounded; no bucket ever gives more than it holds (I3, I5). After EVERY line the scratch item is checked (nothing
   negative, no money at zero quantity, on hand = covered + unvalued) or the document is refused `COST_POOL_INVALID`
   at that line (F1); every refusal is typed (`CostingRefused`, `WipRefused`), never a plain Error (F2).
3. FIFO consumes the oldest remaining layer, of the lot or serial issued when the line names one (D3); each consumption
   is stored per layer and a layer's balance is the sum of its consumptions (I5).
4. A mirror negates the original's stored components and consumptions exactly and restores the same layers (I11); an
   original is mirrored once; a FIFO receipt whose layer is part-consumed cannot be reversed (amendment 7).
5. Unknown cost is unvalued quantity, never zero; an issue touching it is `partial`/`unknown` and the document holds.
6. Once only: a movement already holding a fact is refused (`COST_MOVEMENT_REPLAYED`), however it is re-presented.
7. The stock lock: only pools whose lock `poolLockKey(tenant, environment, company, item)` (no location; F9) the caller
   holds, only its own company, only after the pool's last stored position.
8. The committed book is the replay of its stored facts (`replayCostBook`), never the unrounded scratch; earlier facts
   never change (I12). Replay applies facts in their stored order key, not the caller's row order, and refuses a fact
   of the other method, a duplicate or a second mirror `COST_REPLAY_INVALID` (F5).
9. WIP: completion relieves `W × q / (N − C)`, the last completion or close takes all of W; the finished inflow and the
   WIP relief are one integer (I7); WIP never goes negative; completion at zero WIP, a replayed step, a closed record
   and a missing WIP lock are refused; an incomplete or mixed-currency pool holds on completion and on close (F3); a
   WIP inflow needs an ISO currency and no stored currency is dropped (F4); WIP locks carry tenant and environment.

## Decisions

- Pure library in `packages/domain/src/inventory/costing/` (no I/O; PRESS003-005 clean). Not an engines-manifest row:
  rule 16 polices engine names in generic code and `packages/domain/src` is outside name-law scope (amendment 6).
- Negative stock is never valued (`COST_POOL_INSUFFICIENT`, amendment 18). Inflows valued per line; reliefs once per
  document/currency (X9-S3). A mirror is whole; P4A owns proportional returns. Transfers never reach the engine (I9: P4B).
- Property seeds 60 × 14 documents per method, ~1 s (amendment 8). F7: the oracle is a specification checker (no
  scratch/commit split, no allocator: floor-or-ceiling, half-up totals, largest remainder then row ID); the generator
  mixes mirrors into multi-line documents, 3- and 18-place quantities, CAD+JPY, total costs, and must reach each.
- F9: a completion rounding to 0 (WIP 0.01, plan 3, complete 1) is `zeroValue` by design; the last takes W.

## Controls (`test/evidence/INV-ENGINE-1.expected-red.json`, 37/37 run red for the stated reason and restored)

Claims 1-9: half-up, last-unit, layer-capacity, fifo-oldest, lot-layer, mirror-layers, mirror-once, part-consumed,
unknown-not-zero, once-only, pool-lock, company-wall, append-order, book-replay, wip-remaining/negative/zero/once/lock.
Fix round: line-check, covered-or-unvalued (F1) · typed-refusal, minor-scale (F2) · wip-coverage-hold, wip-mixed-hold,
wip-closed (F3) · wip-currency, wip-balance (F4) · replay-order, replay-method (F5) · once-in-document,
mirror-once-in-document, wip-mirror-once (F6) · residual-remainder, residual-tie (F7) · lock-tenant, wip-lock-tenant
(F9). All `ie1-`; every survivor the review lists is killed. No SQL to bind.

## Gates

Fix round (head `608129c5`, unshallowed): typecheck, `eslint .`, prettier, check:boundaries green. `test:unit` 1587:
1586 pass, 1 fail (`record-import-task` refused the tree dirtied by this record mid-run; clean re-run 5/5). Costing
45/45. Manifest 37/37 red as stated, restored. `regen-shared`: nothing to regenerate. No PostgreSQL file or SQL, so
none run. Full CI: pending (train). No PR opened.

## Test it yourself

```
node --import tsx --test test/unit/inventory-costing.test.ts test/unit/inventory-costing-property.test.ts
#   45 pass: 40.01/4 → 1000,1000,1001,1000; residual cent A 33, B 67, C 0, D 1; mirror+issue → COST_POOL_INVALID
node test/helpers/expected-red.mjs run ie1-line-check   # MUTATION_RED … 3 killed, then restored
```

## Filed

- P4A: point `freezeStockCosts` at the engine and delete its fraction/allocator copy; fold `replayInventoryValue` (P12).
- P4A/P6A amendment (F8): under moving average a part-consumed receipt's reversal must not leave a unit costed above
  anything received (5 @ 0.40 + 5 @ 1.60, issue 4, mirror the first → 1 @ 4.00): refuse as FIFO does, or revalue.
- P4A: treat a thrown `CostingRefused`/`WipRefused` as a refusal; pass tenant and environment in both contexts.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-ENGINE-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"608129c55ddc461720ca6fc2052073069f1e967f",
"changedPaths":["package.json","packages/domain/src/inventory/costing/allocate.ts","packages/domain/src/inventory/costing/engine.ts","packages/domain/src/inventory/costing/index.ts","packages/domain/src/inventory/costing/rational.ts","packages/domain/src/inventory/costing/refusal.ts","packages/domain/src/inventory/costing/wip.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INV-ENGINE-1.expected-red.json","test/helpers/costing-oracle.ts","test/helpers/reachability-producers.ts","test/unit/inventory-costing-property.test.ts","test/unit/inventory-costing.test.ts"],
"symbols":[{"path":"packages/domain/src/inventory/costing/engine.ts","name":"applyCostDocument"},{"path":"packages/domain/src/inventory/costing/engine.ts","name":"replayCostBook"},{"path":"packages/domain/src/inventory/costing/allocate.ts","name":"allocateRelief"},{"path":"packages/domain/src/inventory/costing/wip.ts","name":"applyWipStep"}]}
```
