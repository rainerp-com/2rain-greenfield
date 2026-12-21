# UNIT-STOCK-1 — a bookable unit that is also stock (gap G12)

Status: STOP (design fork in the posting kernel: one confirmed hand-over cannot today change a booking and move stock in one transaction, and choosing how is a Critical kernel decision with silent-harm consequences)
CI tier: pending quick (docs-only STOP record; no code changed; no workflow dispatched per brief)
Branch `packet/UNIT-STOCK-1` from `origin/packet/BATCH-249L` 8a690eff1 (not yet in `origin/main` 445dcc0cf). No migration, no rung, no shard taken. STOP (d) of `AGENTS.md` §3, with (c)-like scale.

## What exists, what is missing, the slice (at most 20 lines)

1. Exists: tracked booking Hand over / Return run `platform.booking_apply` (SQL, `db/migrations/0141_booking_state_limit.sql:47`) in its own idempotent transaction (`withIdempotentTransaction`, `packages/postgres-provider/src/booking-capability-executor.ts` `execute`). Second possession and start-after-hand-over are already refused (`refuseSecondPossession`, `refuseHandedOverStart`).
2. Exists: the linked-step block runs a person's move plus one Hand over / Return / move on the linked record in A's transaction (`linked-step-runner.ts`; it calls `booking_apply` inside A's transaction). It has no stock operation.
3. Exists: the stock kernel's transfer (`PostgresInventoryPostingService.postTransfer`, `inventory-posting-service.ts:1147`) — but only for the first-party inventory transaction family (`authoredTransactionFamilyId`); and `#post` owns the whole top-level transaction: `BEGIN` at :1455, then the stock-identity locks before anything else (the serializer contract, `stock-serializer.ts`; kernel note row 2).
4. Exists: owner-built stock documents (`documentStock/v1..v5`, `document-posting-schema.ts`) admit only `issue`, `return`, `receive`; the attestation table is pinned to them (`db/migrations/0099_document_stock_issue.sql:27` `CHECK (effect='issue')`, widened later per effect).
5. Exists: line stock (PARTS-FROM-STOCK-1) and line holds take stock through a slip a person confirms separately — an issue, not a move to another location of the same company.
6. Missing: any path where the confirmed hand-over moves an item between two of the company's locations, and the confirmed return moves it back, under the one confirmation. Neither engine can enter the other's transaction today.
7. The smallest generic slice is therefore not small: it needs (A) a kernel composition rule, (B) a `documentStock` transfer effect (attestation migration, `plannedMovements`, replay digests, writer inventory), (C) a booking-slot stock link compiled into the booking operation, (D) Customize + drafter parity, (E) the signed-in owner journey and four controls.

## The fork the orchestrator must rule on (one of)

- **K1 — the kernel calls the booking.** A new kernel entry (`postBookingCustody`) takes the stock locks first, writes the transfer, then calls `booking_apply` on the same client before the observed-write-set check and commit. Booking writes go to `platform.booking_*` tables, outside `moduleWriteCounters` (schema-filtered); whether `booking_apply` also touches the owner's module row must be checked before the observed write set can stay as is. Cost: `inventory-posting-service.ts` (Critical) learns about bookings; one grant must cover both effects (today `booking_apply` consumes a booking grant and stock consumes `inventory_attest_document`).
- **K2 — the booking calls a SQL stock writer.** `booking_apply` (or a wrapper) writes the movement rows in SQL. Rejected by this lane: it is a second posting path, which the brief forbids and the kernel note's "ONE `#post`" row forbids.
- **K3 — two confirmations.** Hand-over prepares a transfer slip in the booking transaction (as line stock does); a person confirms the slip through the kernel. Cost: between the two, the unit is "handed over" but still in stock — exactly the brief's control "a hand-over that moves no stock" — so it does not close G12 as written.

Lane recommendation: K1, with the booking command and the stock lines signed into one reviewed grant (the booking grant, extended with the transfer lines' digest), behind a new documentStock transfer effect.

## Proposed slices once ruled (each a vertical of its own)

1. Kernel K1 + `documentStock` transfer effect (migration next free after 0217; Critical; controls: repeated posting on replay, wrong location, crossed company).
2. Booking slot stock link: `declareBookingSlot` (tracked) widened with `stock: { item, quantity: 'booking', from: <location link>, out: <location link> }`; compile, drafter (no new AI exception: same member), Customize form field.
3. Owner journey: retire `G12-rental-not-stock` in `test/postgres/combined-business-rental.test.ts` per `test/helpers/combined-business-gaps.ts`, run signed in through draft-review-publish (no demo actor; today that shard uses `northstar-demo-actor` cookies and a `buyer` fixture employee — G03 and G11, other lanes).
4. Inventory value includes units out with the customer (a transfer keeps value; read it in `inventory-valuation-read-model.ts`).

## Decisions

- No code written: a partial K1 in `inventory-posting-service.ts` pushed to an integrating branch is worse than none.
- K2 rejected outright (second posting path).
- Booking policy stays per business: a quote never touches stock; only the tracked slot's Hand over / Return would.

## Gates

- `scripts/check-records.sh` on this record only (docs-only commit). No typecheck, unit or PostgreSQL run: nothing executable changed. PostgreSQL was installed in the sandbox but not used.

## Controls

None: no silent-harm claim is made by a docs-only STOP.

## Test it yourself

Nothing to test yet. To see the gap today: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/combined-business-rental.test.ts` — the unit goes out and back and the inventory movement count is unchanged (it asserts that, as gap G12).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIT-STOCK-1","base":"8a690eff148c7e27dee5ed241e3f23f01d728a65","head":"7f818ec652a668f4da733eb5ada641ccab372d0d","changedPaths":["docs/execution/packets/UNIT-STOCK-1.md"],"symbols":[]}
```
