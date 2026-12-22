# ADR-0016: Stock identity, the versioned dimension set, and unit immutability

Date: 2026-07-26
Status: accepted (orchestrator ruling, user-authorized 2026-07-26; the implementing packet is
the G3 stage cut, which must land the contract before the first posted movement exists)
Tier: Critical (review per `review-tiers` when implemented)

## Context

Plan §6.3 defines inventory truth as `onHand(item, location, atTime)`. Plan §12.6 defers
lot/batch, serial, expiry, quarantine status, and bins to N3, and units-with-conversions
alongside them.

Every one of those is **a new member of the key of an append-only ledger this program has
promised never to rewrite** (ADR-0007, plan §7.4). On the day lot tracking ships, every
movement posted before it has no lot value and never can — the information did not exist.
That is not a defect to be engineered away; it is a fact about the world. The defect is
leaving it *undeclared*, so that every report, recall, count and audit thereafter has to
encode an era boundary nobody wrote down.

The same shape applies to the item's base unit. Plan §2.2 fixes one declared base unit per
item and §6.3 posts quantities in it. Changing that unit after movements exist silently
restates the meaning of every historical quantity.

The prior-art audit did not name this failure mode. It is recorded as **G1** in
[`prior-art-failure-modes.md`](../execution/prior-art-failure-modes.md).

## Decision

### Stock identity is a declared, versioned tuple

Inventory truth is keyed by a named **stock-dimension set**, not by an implicit tuple
hardcoded into read models.

```text
northstar.stock-dimension-set/v1 = (legalEntityId, itemId, locationId)

onHand(stockIdentity, atTime)
  = SUM(posted inventory_movement.quantity_delta up to atTime)
  grouped by the declared dimension set
```

`legalEntityId` enters the set by [ADR-0015](ADR-0015-legal-entity-business-dimension.md).
The set is a compiled artifact with a version, not a convention.

### Every posted movement stamps the version it was posted under

Each `inventory_movement` row carries `stockDimensionSetVersion`. It is immutable, like
every other property of a posted fact.

This single column is the whole mechanism. It converts "stock received before we tracked
lots" from tribal knowledge into a **queryable, joinable, reportable fact**. An operator
asking "which of my stock has no batch attribution" gets an exact answer instead of a
date someone remembers.

### `unspecified` is a member, not a null

When a dimension exists in the current set but not in the version a movement was posted
under, it resolves to the declared `unspecified` member of that dimension's domain.

`unspecified` is a first-class value: it groups, filters, aggregates, renders, and is
addressable by the agent. It is never `NULL`, never the empty string, and never a magic
sentinel that a query has to know about. Balances therefore remain total over the current
dimension set for all of history, and adding a dimension **cannot change any existing
answer** — a pre-extension balance and a post-extension balance for the same stock agree.

### Extending the set is a governed versioned event

Adding a dimension is never an ad-hoc migration. It requires, in order:

1. a new dimension-set version with the added member and its `unspecified` value;
2. compiled read models and queries keyed on the new set, proven to reproduce every prior
   balance;
3. a declared **re-baseline operation** — a named inventory operation that appends
   movements attributing existing `unspecified` stock to real dimension values, with the
   ordinary reason, actor, approval and correction-lineage evidence; and
4. an activation blocker for any capability that requires a dimension the tenant's active
   version does not carry.

Re-baselining appends. It never rewrites, backfills, or reinterprets a posted movement.
A tenant that never re-baselines keeps a permanently correct, permanently `unspecified`
history, and that is an acceptable end state.

Removing a dimension is unsupported and fails closed. Reordering members does not change
identity; the set is a set.

### Base unit is immutable once stock exists

An item's declared base unit is part of its posting identity.

- Once any posted movement references an item, its base unit **cannot change.** The
  operation fails closed with a typed diagnostic naming the first movement that binds it.
- Selling or buying in another unit is a **conversion capability** (N3), which converts at
  the document boundary and still posts in the base unit. It does not restate the ledger.
- An item whose unit was genuinely wrong is corrected by archiving it and introducing a new
  item, with the ordinary correction lineage. There is no in-place retype.

This is one compiler rule and one provider constraint. Written now it costs a sentence;
discovered at N3 it costs the ledger.

### What this ADR does not decide

It does not add lot, serial, bin, expiry, or unit conversion to launch scope. Those remain
N3 (plan §12.6). It decides only that the ledger is shaped so they can arrive without an
era boundary that nobody declared.

## Consequences

- Adding lot/serial/bin/expiry at N3 becomes a versioned capability addition with a named
  re-baseline path, not a schema event and not a history rewrite.
- The `unspecified` member costs one enum value per dimension and buys totality: no query,
  report or agent answer needs to know when tracking started.
- One extra column on the movement table (`stockDimensionSetVersion`) and one compiler rule
  (base-unit immutability) are the entire launch cost.
- G3 inherits a hard sequencing constraint: **the dimension-set contract must exist before
  the first movement is posted.** After that, movements exist with no version stamp and the
  era boundary this ADR prevents is already created.
- Reserving physical lot/serial/bin columns now was offered and rejected. The version stamp
  subsumes it: it makes extension governed without carrying four unused columns through
  every index and every query plan from G3 to N3.

## Evidence

- Plan §6.3 inventory truth model, §6.4 invariants, §12.6 N3 capability list, §14.3
  inventory property suite.
- ADR-0007 append-only posting truth: the no-update, no-delete guarantee that makes an
  undeclared era boundary permanent.
- ADR-0011 storage-target payload versioning and additive transition classification, which
  the dimension-set version reuses rather than duplicating.
- [`prior-art-failure-modes.md`](../execution/prior-art-failure-modes.md) **G1**.

## Enforcement

- Compiler: read models and queries over inventory lower against the declared dimension set;
  a hardcoded `(item, location)` tuple in a compiled projection fails closed — **corrected 2026-09-01 (`5g3-prog` A6): no such general rule exists in `packages/compiler/src/conformance.ts`; the one shipped projection is pinned by the posted-stock ABI conformance ADR-0057 installed, and the general rule is owed by whichever packet next compiles a stock projection.** An item
  definition that permits base-unit mutation fails a stable diagnostic.
- Provider: `stockDimensionSetVersion` is `NOT NULL` on every posted movement; a base-unit
  update against an item with any movement fails closed.
- Property suite (plan §14.3): adding a dimension to a fixture set and replaying the same
  event history reproduces byte-identical prior balances — the executable form of "adding a
  dimension cannot change an existing answer."
- G3 gate: balances are reconstructible per dimension-set version, and a recorded negative
  control proves the reconstruction fails when the version stamp is absent.

## Amendment v2 — one tracking-number member (LOT-SERIAL-1)

Status: **Accepted, 2026-12-22.** The owner's words: "Yes, add serial and lot tracking,
also returns". Built on `packet/LOT-SERIAL-1` and `packet/LOT-SERIAL-2`. The yes covers one
permanent tracking-number member of stock identity, off until the company's owner turns it
on, one-way. It is no yes to anything else: the switch is the owner seat's alone.

**The question the owner answered:** add one permanent "tracking number" member to stock
identity, used for both lots and serials, with all earlier stock shown as "Not tracked",
accepting that the member can never be removed from a database once it has posted its
first tracked (v2) movement?

What v2 declares (the frozen contract `stockDimensionSet.v2`, validated by the compiler):

- `northstar.stock-dimension-set` v2 = (legalEntityId, itemId, locationId, trackingNumber).
- An item is not tracked, tracked by batch (a lot of any quantity) or tracked by unit (a
  serial: each movement moves exactly one and the number is on hand at most once in the
  company). The owner names the number (lot, serial, batch, heat) in their own words.
- A movement carrying a tracking number is stamped `v2`; every other movement stays `v1`.
  A v1 movement's tracking member resolves from its stamp to the declared unspecified
  member `northstar.stock-tracking-number:unspecified` ("Not tracked"). That value is never
  stored and never accepted as a real number. No posted movement is edited; a release from
  before v2 still compiles (the compiler admits the v1 shape or the v2 shape, never a mix).
- The posting kernel, inside the posting transaction and under the item row lock every
  posting already takes, refuses: a number on an untracked item, a missing number on a
  tracked one, a unit line moving other than one, and a unit number on hand twice anywhere
  in the company. The per-identity negative check now projects per tracking number and
  refuses a negative tracked balance whatever the company's negative-stock dial says: that
  is how a wrong lot and a serial shipped twice refuse.
- Serialization: the advisory lock stays per (company, item, place); cross-place serial
  uniqueness rides the existing `FOR NO KEY UPDATE` item row lock.
- `posted_stock_balance` (ADR-0057) stays the per-(company, item, place) rollup, summed over
  tracking numbers; per-number balances are read from the movement ledger. Reservations
  hold by item and place as today.
- Cost stays moving average per item. Per-lot or per-unit actual cost is a later per-item
  choice, not part of v2.

- **The tracking number's one canonical form** (fixed before any v2 movement can exist):
  Unicode NFKC; zero-width, format and control characters removed; surrounding whitespace
  trimmed; inner whitespace runs collapsed to one space; compared without case (the stored
  key is upper case). Variation selectors are invisible too. A character the running Unicode
  version does not know refuses the number, so the key never depends on which version wrote it. That form is the stock identity and the key of every uniqueness rule:
  `S-001`, `s-001` and a spelling with a zero-width space are one stock. The form as typed
  stays on the document line for display only. An empty canonical form is refused.
  (`canonicalStockTrackingNumber`, `packages/canonical-model/src/stock-tracking.ts`.)
- **The door is a company setting, off by default** (migration 0237): "Track lots and
  serial numbers". Only the owner seat turns it on (a signed-in staff owner; there is no
  permission for it, so no role, not even one with "all", can hold it, and an AI employee is
  refused), for an active company of its own environment, by confirming in plain words that once the first
  tracked movement posts, the tracking part of stock identity can never be removed from
  this database. It is one-way. Until a company turns it on, no movement carrying a number
  posts there (kernel), and no item can be given a tracking mode while no company of the
  environment has it on (item write path; items are shared by every company).
- **An item's Tracking mode is fixed once the item has stock history**: any movement (in
  any company), a live hold, or a live line of a stock document or stock count that names
  it, supplied or built by the owner. An order or quote line, a bookable unit and
  a unit conversion are not checked: they move nothing. Empty and "Not tracked" are one mode. The item write path refuses the change under the item row lock, and the
  kernel fails closed if an item's history and its mode ever disagree. A later guarded
  conversion ("assign tracking numbers") may lift the untracked-to-tracked case only.
- Serial uniqueness is per company; the same number may exist under two items or in two
  companies.

What becomes permanent, in one sentence: once a company posts its first movement that
carries a tracking number, that movement and its canonical number stay in the stock ledger
forever and the tracking-number member of stock identity can never be removed from that
database; before that nothing in the stock ledger is permanent (existing rows are not
edited; the release adds empty columns and one enum option, and the company switch row).

The owner's yes ("Yes, add serial and lot tracking, also returns", 2026-12-22) covers the
kernel member, its canonical form, the switch, and a number on every way stock moves:
adjustment and transfer, goods receipt and return to the supplier, shipment and its
correction, stock count, a sales order's hold, the stock documents an owner builds, and a
booked record's hand-over and return (LOT-SERIAL-2). Where a path cannot name a number yet
it refuses a followed item in words: the hold a record's own step places by quantity, and a
take-from-stock setup made before its lines had a number.

Not built (follow-ups): the re-baseline operation that assigns numbers to existing "Not
tracked" stock, and expiry on the tracking number. Cost stays the item's moving average.
