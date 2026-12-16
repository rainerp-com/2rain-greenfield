# BUILDER-RESERVE-LINK-1 boundary

Status: **blocked on a shared contract.** No code was added for this packet.
Branch `claude/builder-reserve-source-1-971wbj`; prior tip `2a3a14ae4`.

## Goal

Let a reservation point to an owner-selected eligible demand line (from
`reservationSources`, `packages/customization/src/reservation-source.ts`)
using existing general relationship customization, without repointing an
existing relation, creating a second inventory pool, or using free-text
identity.

## Why it cannot be expressed today

1. **Customization refuses the link.** Applying
   `addLink {entity: northstar.app:entity.reservation, target: <owner lines entity>, label: 'Demand line'}`
   through `applyChain` on a released owner order (line-stock fixture) returns
   `unsupported` / "links on built-in record types are not supported yet".
   - `packages/customization/src/apply/link.ts` `checkCreateTimeLinks` returns
     `addLinkLaterRefusal()` unless the source is a record type the owner built
     (`linkableLaterTypes`, called from `packages/customization/src/apply.ts:193`).
   - `addLink` in the same file also requires `isTenantId(patch.entity)`
     (`custom_` prefix, `apply/shared.ts:58`). `reservation` is supplied.
2. **The existing link stays required.** `reservation_order_line`
   (`packages/domain/src/sales/definition.ts:873`, built by `relation()` at
   `:1795`) is `required: true`, `manyToOne`, delete/archive `restrict`,
   targeting `sales_order_line`. A second link would still leave every
   reservation needing a sales order line: a fake sales line (second
   identity) or a repoint, both excluded.
3. **The reverse direction is wrong.** A link from the owner line to a
   reservation is one reservation per line, and the engine creates
   reservation rows itself, filling only `reservation_order_line`.

## How the existing reserve engine is reached

- Route: `reserve` / `release` in `order-action-routes.json`, pinned to the
  supplied `reservation` entity.
- Executor: `packages/postgres-provider/src/fulfillment-capability-executor.ts:69`
  calls `fulfillmentBinding(storage)` with no roles.
- Binding: `packages/postgres-provider/src/fulfillment.ts:212`
  (`reservationOrderLine` and siblings) requires every line link to target one
  line entity.
- Reserve: `packages/postgres-provider/src/fulfillment-lifecycle.ts` locks and
  follows `reservation_order_line` → line → `sales_order_line_order`
  (~230–300), shortage/open-line check at 397–410.

## Missing contract (precise)

1. **Released demand-line reservation link.** For each released owner order
   whose lines are planned and taken from stock (`take.lineStock`), the
   release declares an optional `reference` relation from `reservation` to
   those lines, delete/archive `restrict`.
2. **Exactly-one order line.** `reservation_order_line` becomes optional and
   a database check requires exactly one of the reservation's order-line
   relations per row. Supplied orders keep their link and behaviour; one
   stock pool.
3. **Same for shipping.** `shipment_line_order_line` and
   `sales_order_shipped_order_line` need the matching link so availability
   and shipped figures follow the line.
4. **Engine roles.** `fulfillmentBinding(target, roles)` accepts the chosen
   line roles (`FulfillmentRoleIds`, today never passed); the reserve reader
   takes order, item, unit and quantity columns from
   `packages/postgres-provider/src/reservation-order-line.ts` instead of the
   sales line's. Type gaps to settle: item is a uuid link (sales: text id),
   unit optional text (sales: required base unit), quantity
   `numeric(18,3)` nullable (sales: `numeric(38,18)` required).
5. **Customization entry.** Either the compiler emits the link with no owner
   step, or `addLink` admits a supplied source only for this released
   reservation link.

## Smallest generic next step

Item 1 plus item 2 in the sales definition and compiler: an optional
reservation→owner-line reference relation per released stock-taking order,
with an exactly-one check across the reservation's order-line relations.
That is a shared contract and schema change and needs its own charter.

## Ready on this branch (read-only, feeds a preview only)

- `reservation-source.ts` (customization): eligible released sources.
- `reservation-order-line.ts`: verified storage resolver for owner lines.
- `reservation-line-read.ts`: authorized read of one open line.
- `reservation-place-figures.ts`: on hand / held / usable at the place.
- `reservation-line-figures.ts`: net shipped (double-collect); held
  unavailable (`reservationsCannotReferenceLine`).
- `reservation-capacity.ts`: reservable quantity from supplied figures.
