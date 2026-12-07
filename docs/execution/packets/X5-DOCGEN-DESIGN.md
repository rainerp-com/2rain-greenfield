# X5-DOCGEN-DESIGN — one record raises another, and its lines join the open invoice

Status: AMENDED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47719962768
Design only, no product code, no migration · tier: docs · Critical paths touched: none · stops: none.
Base `origin/main` `79fdcdac3` (re-cited, amended 2026-12-06). Note: `docs/design-notes/X5-DOCGEN.md`.

## Summary
Two members: `declareDocumentGeneration` (`create`: record → record through the target's create; `bill`: line-table
lines → supplied lines with a per-line role, a declared earned day and a line-plus-header-fields fence) and
`declareDraftGathering` (by link or by counterparty). Amended to answer `reviews/X5-DOCGEN-design-read.md` in full;
orchestrator rulings recorded as the owner accepting the recommendations. Slices 2 and 3 wait for BILLING-BINDINGS-1B.

## Answers to the design read, by number (note § in brackets)
| # | Answer |
|---|---|
| A1 | Ruled: `bill.earned` = a date field on the source or line, or the press's business day, per business; X5 passes `earnedThrough`; preview sentence; `earnedDayMissing`; D17 (§2.1, §7) |
| A2 | Ruled: per-line role (choice field mapped to roles) in slice 2; one bill generation per (line table, document), refused by name; D6 one press (§2.1, §6) |
| A3 | Ruled: fence = line revision + counterparty, currency, anchor link, company (+≤8 declared); issued rows on line revision only; mixed press drafts new, names invoiced; header revision verified not bumped by line writes; D18 (§2.1, §3) |
| A4 | Review walks the generation's live rows for the source; gone lines withdrawn; withdraw-only press succeeds and says so; D15 (§3 step 3) |
| A5 | (a) counterparty and currency compared, not keyed; (b) >1 draft refuses `manyOpenDrafts`; (c) anchor on the row, checked at issue; (d) anchor customer checked before the first draft; D9, D19, D20 (§3) |
| A6 | `consume_once` column + neutral partial index; D4 tests the index directly with the review bypassed (§3.1) |
| A7 | Core reader by supplier and source, Critical; `invoiced` operand (`notOnInvoice`, `notIssued`) for PARTS and TIME-CLOCK (§3.1) |
| A8 | Raise runs the target's own create with `templateLines`; 100-line cap stated; D1 derived case (§3) |
| A9 | One anchor rule: `gatherFrom` self or a link, on X5 and (additive) `bindRatePlan`; counterparty is its own kind (§2.2, §3.1) |
| A10 | Slice 3 link kind needs CUSTOMIZE-LINK-LATER on published invoice types, else new types; counterparty kind works today; slice 1 `backLink` same (§2.2, §8) |
| A11 | Amount ≤ 2 decimals at authoring; zero/negative/blank refused at press; fixed code = field currency; no calculated/input/totalled copied cells (§6) |
| A12 | Ruled: `bill.lines` tagged union, `kind: 'relation'` from slice 2; key's last part is an opaque line key (§2.1, §10) |
| A13 | Ruled: key `[source type, line table, document, record, line key]`, no generation id; D16 (§10 door D1) |
| B1 | Re-cited on `79fdcdac3`: S36 probe :322-324, `draftLinesProblem` open-item.ts:1475, 1A on main (header) |
| B2 | Relaxation is one function moved, taken from 1B's result; slice 2 waits for 1B (§2.3) |
| B3 | `alreadyInvoiced` says void only when nothing is applied, else credit (§6) |
| B4 | Lock-order sentence rewritten: no cycle because only Generate takes coverage rows (§3 step 2) |
| B5 | Line fill claims (0089) and progress links named, with why they do not serve (verdict) |
| B6 | Source-read and confirmation paths marked unverified; D3 and D7 prove them; D13 covers claim 6 (§4) |
| B7 | D10 control: test-only `CREATE OR REPLACE` inside the test transaction, rolled back (§8) |
| C1 | Fits: per-line role + `invoiced` operand beside PARTS's line-edit rule; no shape conflict with PARTS-FROM-STOCK-1 `c887ad48b` (§9.1) |
| C2 | Ruled route 1: time approval writes labour lines; no `time_invoice_sources`; rate is a business-kept field copied to the line; TIME-CLOCK slice 6 rewrite owed, five items (§9.2) |
| C3 | Carries both without redesign once A2, A7, A9, A12 land in slices 2-3 (§9.3) |
| D1-D6 | Each a door with a plain recommendation for the owner report (§10) |
| E | Slice 1 buildable now; 2 after 1B (A1, A2, A3, A4, A6, A7 inside); 3 after 2 and 1B, LINK-LATER for link kind on published types; 4 credit side + core credit release (§8) |

## Overlap
- BILLING-BINDINGS-1B (building): its S22 part changes the Name relaxation; slice 3 changes `bindRatePlan` and
  Generate's draft choice. Slices 2 and 3 are built on 1B's result and wait for it to land.
- PARTS-FROM-STOCK-1 (building): no conflict with X5's role or `invoiced` read. Named conflict for TIME-CLOCK route 1:
  PARTS host lines are editable only in the initial state and not while a slip waits (§9.2 item 5).

## Owed elsewhere
- TIME-CLOCK slice 6: rewrite onto route 1 (drop `time_invoice_sources`, lock via `invoiced`, credit release via X5
  slice 4, labour line write path past PARTS's guards) (§9.2).

## Decisions (one line each)
- Gathering lives on the document (by link or by counterparty); counterparty and currency are compared, not keyed.
- Amounts are copied, never computed; the labour rate is a business-kept field on the line.
- A generated line is consumed once by what was billed onto what, not by the button that billed it.
- No timing rule in code: each business decides when it presses and issues.

## Gates
`scripts/check-records.sh` (docs-only commit); CI covers the rest on push.
