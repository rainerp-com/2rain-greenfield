# MFG-AUDIT-1 — can a small manufacturer run BOMs, orders and work orders from Customize and the built-in modules today

Status: AMENDED (audit; review owed)
CI tier: full (pending)
Packet: test and audit doc only. No product code, no migration, no rung. Base `origin/packet/TRAIN-3` `c3910fd2`;
branch `packet/MFG-AUDIT-1`. Full CI not dispatched (per the brief); no PR.

## For the owner, in two minutes

**Short answer: not yet as one flow.** Buying and selling are there: the built-in sale order, shipment, invoice,
purchase order and goods receipt (with the supplier's cost), stock on hand, stock value and a buying worklist all
ship today. There is no built-in bill of materials or work order, so you build them in Customize, and you can:
a Bill of materials with its parts and their cost, a second level (a part that is itself made), a Work order with its
materials and steps, a customer order, a time clock on the work order, a button that takes the materials out of the
warehouse (typed as JSON, no screen yet), a material request raised from the work order, and an invoice that posts to
the books.

What does **not** work yet:
1. The work order cannot fill its materials from the bill of materials times the quantity you are making. The engine
   that does this exists (line fill); Customize does not offer it.
2. A value cannot read another record (the item's standard cost, the work order's quantity, a sub-assembly's cost,
   stock on hand). Four of these are accepted on save and then fail when the app is built.
3. A work order cannot be started from the built-in sale order, nor one per order line.
4. Parts taken from stock carry no cost; clocked hours are not added up; once a work order has a stock button or a
   clock its cost totals stop building (fixed on a branch not yet integrated).
5. Nothing puts the finished product into stock, and a purchase you built yourself cannot be received into stock.
6. Nothing shows what is short or counts work orders as demand.
7. Built-in invoices, bills and all stock movements post nothing to the books (ruled must-fix; designed, not built).

Every gap maps to a generic block that also helps fabrication, rental and repair, distribution, logistics and
handyman businesses. None is a manufacturing-only screen. The table is `docs/execution/audits/MFG-GAPS.md`.

## Claims
1. `test/unit/mfg-discovery.test.ts` walks the manufacturer through steps P, A-G (52 steps) with the real parser,
   apply path (link check on) and in-process compile; refusals are asserted with their exact current text, and the
   chain of kept steps compiles together.
2. `docs/execution/audits/MFG-GAPS.md` gives every step as works / JSON-only / missing, and twelve generic blocks
   with reuse, size and the other businesses each helps; section G cites ACCOUNTING-STATUS amendment 18, the
   ACCT-TAX-RETURN-1 stop ruling and the ACCT-DOC-POSTING design.

## Gates
- Local: typecheck, eslint, prettier --check, `test/unit/mfg-discovery.test.ts` 54/54 (about 15 s), `test:unit`
  1596/1596 (a first run in a shallow clone failed 16 `git show <old sha>` fixtures; unshallowed, all pass).
  Registered with `node scripts/regen-shared.mjs`.
- Full CI: not dispatched (brief). Line 4 stays pending.

## Decisions
- In-process compile (`compileCustomizationCandidate`) as DIST-AUDIT-1; the isolated worker is not used.
- Probes for members that do not exist use plausible generic names (`declareLineExpansion`, `declareLineFill`,
  `addActualHoursTotal`, `declareStockReceipt`, `declareLineDemand`, `declareStockPosting`); they prove absence only.
- Derived targets are optional fields, so a compile refusal names the real cause (a cross-record operand), not
  "a derived value is optional".
- C07 (approval) is not kept so that the walk can reach the stock steps; D01a/D01c record the order dependency.
- Finding for the next read (block 9): `requireApproval` added after `declareLineStock` is accepted and compiles,
  though the reverse order is refused with "stock cannot be kept in step with it". Not fixed here.
- `MFG_SKIP` and `MFG_DUMP` env switches isolate or dump steps; unset in CI.

## Test it yourself
`node --import tsx --test test/unit/mfg-discovery.test.ts` (about 15 s), then read the plain-words section and the
gap table of `docs/execution/audits/MFG-GAPS.md`.
