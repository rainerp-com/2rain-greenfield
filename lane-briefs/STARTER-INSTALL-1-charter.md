# STARTER-INSTALL-1 — charter: install a ready-made app from existing blocks

Status: DRAFT 2026-12-21, for the owner's go. Step 1 of the distributor app plan. Do not start until batches 249 and 250 are on `origin/main`; branch from there. References below were read at `origin/packet/BATCH-250B` `7a754fc1c`; re-check them at the start.

## Outcome (owner's words)
"I sign in to an empty company, choose a starter app, and approve it piece by piece. I get purchase orders, goods receipts, supplier bills, supplier payments, sales orders with invoices, and customer payments, without designing anything."

**Editable, with limits today.** What is installed is ordinary owner-built records, but the signed-in version can publish only added fields (where hosting allows storage changes), staff roles and the Builder's fixed shapes. Layouts, rules, automations and edits to a live design wait for step 5 of the plan. No screen, record or report may claim more.

A starter is **data**: an ordered list of the choices a person makes on the Builder today. The runner is generic. Distribution is the first starter, never a special case.

## What exists
- The six designs, clicked by an owner: `test/helpers/owner-clicks-purchase-designs.ts` (`PURCHASE_DESIGNS`, `SALE_DESIGNS`).
- The Builder turns choices into a change, previews, saves and sends it: `staffFieldPreview` (`packages/postgres-provider/src/staff-field-preview.ts`), over the drafters in `packages/customization/src/linked-document-draft.ts`.
- The staff worker rebuilds that change from the same choices and refuses any other shape: `matchesLinkedDocument`. The starter stays inside those shapes, so admission does not change.
- Reading choices back out of a saved change: `savedSupplierSettlement` (same file) is the pattern.

**Not proven anywhere:** all six designs live in one company. The purchase and the sale journeys each install four. Slice 1 settles this first.

## Slices, in order
1. **The six together.** Write the starter as data and publish its six steps in one company through the existing Builder path: purchase orders, goods receipts, supplier bills, supplier payments, sales orders with customer invoices, customer payments. Prefer those plain names, with everyday line and field names; if a name is refused, use the nearest free one and report it. If two designs conflict, fix the drafter generically or STOP.
2. **The Starter app panel** on the signed-in Customize page, for a person who may customize. It lists the steps, each as: not started, ready to preview, waiting (with the reason), ready on Decisions, live, or refused. One button previews the next step, already filled in; the person may change names and number prefixes only, then Save draft and Send for review as today. A step opens once the steps it links to are live. An empty company's Today page links to the panel.
3. **Leave and return.** Progress is worked out from the live app and the person's recorded changes, never from a tick box. It survives sign-out, a worker restart, a refused step and a renamed step. A name already in use is refused in plain words, with a chance to choose another. Pressing twice creates nothing twice.
4. **The proof.** A new owner-clicks journey, clicks only: install the starter; do the existing company-page tasks by hand (books start, chart, stock accounts); then buy 10, receive, bill, pay, sell 6, ship, invoice, collect; then read stock and a balanced trial balance on the product's pages.

## Decisions already made
- One review and approval per step, in order. No combined set and no wider worker admission here; that is step 5 of the plan.
- The starter goes through draft, preview, review and approval like any other change. No shortcut, no automatic approval, no direct writes.
- The starter's content lives in `packages/domain/src/starters/` (new), because generic packages may not name business records (`test/architecture/first-party-names.policy.json`). It must not import the demo actor or seed (`test/architecture/pilot-identity-boundary.test.ts`). The staff composition root passes it to the generic runner.
- No migration, permission or grant. Until the menu block below is built, the menu shows both the built-in and the starter's lists; the record says so.
- Hosting still switches on `STAFF_ERP_DRAFTING=on`, unless batch 250 has made it the default. Do not change the default here.

## The writer decides alone
Panel wording and layout, the runner's module name, how step state is computed, and field names in the starter.

## Lease
Owns: `packages/domain/src/starters/**`, one new runner module, the new tests and this packet's record.
Bridges allowed: `staff-field-preview.ts`, `linked-document-draft.ts`, `apps/api/src/pilot-composition-root.ts`, and in `apps/web/src`: `surface-runtime.ts`, `component-registry.ts`, `app-server.ts`, `surface-composition.ts`, `surface-contract.ts`; `test/helpers/owner-clicks*.ts`.
Stay out of: `inventory-posting-service.ts` (UNIT-STOCK-1), the approval service (OWNER-APPROVER-1), billing bindings (BILLING-MANY-1), labour cost (LABOUR-COST-2), and the review and go-live code in `customization-service.ts`.

## Critical set and review
No Critical path is expected. One ordinary review, which also checks the claims below. Touching a Critical path (`AGENTS.md` §4) means a Critical review first.

## Controls (one failing-first check each)
1. A step whose links are not live cannot be saved or sent. 2. A repeated send creates one request. 3. A person who may not customize sees no panel and is refused on a direct post. 4. A starter step changed beyond its names and prefixes is refused.

## STOP and report
Any migration, new permission or grant; any change to what the worker admits; a design conflict that needs a new record shape; a red CI you cannot make green honestly.

## Decided by the owner, 2026-12-21: built-in lists are hidden by a Customize block
The built-in sales, purchasing, receiving and invoice lists will sit beside the starter's until `MENU-VISIBILITY-1-charter.md` is built. Hiding is a generic Customize change: previewed, approved, and undone by a second approved change that shows the lists again. A separate owner setting was rejected, because it changes the app outside its published version. It hides lists from the menu only: permissions and direct links stay. Today queues for the starter's own records are a further packet. Build the menu change before the pilot, and not at the same time as this packet: they share files.

## Not in this packet
Hiding built-in lists. Guided company setup, sales tax, returns, stock value on screen, other starters, combining steps into one approval, importing a starter from a file, or editing beyond names and prefixes during install.

## Gates and evidence
CI green on push; `scripts/check-records.sh`; `node scripts/regen-shared.mjs --check`; every PostgreSQL file added or touched is run. Record in the packet the seconds from "choose starter" to "last step live", and the longest single wait. The journey gets its own shard: a single file may take 1,100 s (`test/helpers/postgres-shard-estimates.json`), and four designs with trading already take about 600 s. Measure in slice 1. If six do not fit, one file installs all six and buys, a second installs the steps a sale needs and sells, and the record says no single test covers both. Raise no limit.

## Test it yourself (the writer completes this with exact commands)
Sign in as the owner of an empty company, open the starter, approve the six steps, set up the books on the company page, then buy, receive and sell one item. Expect the six new lists in the menu and stock that matches.
