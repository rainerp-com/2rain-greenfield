Noor keeps candles in pieces and has put "Units" away. A new candle asks no unit, and the program writes "piece" for Noor.
An old file that still says "kg", a page left open from before, a button, a workflow or an outside program is told: "Base unit" belongs to "Units", which this company does not have. Nothing is saved.
The same holds where the program itself makes a slip, a count, a return, a hold, a bill or an invoice: never 8 kg that lie there as 8 pieces.
What was typed before is never written over, not even with "piece".
**Nobody who works today notices anything:** no part of ours has boxes yet.
**You have to decide nothing here.**

# PARTS-1, slice 2: the wall

Status: BUILDING
CI tier: pull request
Branch `packet/PARTS-1-WALL`. Design: `PARTS-1-design.md`, sections 3 and 7. In it: slice 1 as joined (b7c9cc41d6) and batch 307 (955b5576ec). RUN = I ran it. **New rights, logins, functions of the database, migrations, change kinds: none.** Critical: stock, money, rights.
**RULE ZERO.** Which blocks make this? None is added. One rule stands at one place, and every door asks it. Nothing names a part, a box, a record type or a trade. The proof stands on a made-up "Kite stand", "Zibbet" and repair order.

## What it is
| File | What it does |
|---|---|
| `absent-values.ts` | the one rule. New record: the filler is written, the filler itself may be sent, anything else is refused by name. Edit: every value is refused, the filler too |
| `module-runtime-interpreter.ts` | whoever sends a record meets it in `parseMutationInput`, before any check, so rules and the history read the filler |
| `absent-row.ts` | the same rule for a row that an engine stores by itself. An engine that does not know its release writes nothing |
| `inventory-posting-service.ts`, `stock-count-route.ts`, `line-stock-draft.ts`, `line-stock-hold.ts`, `settlement-capability-executor.ts`, `open-item-capability-executor.ts` | the six writers ask it at each INSERT and where they write figures over a row; stock proves afterwards what was written against the same |
| `row-writers.ts` | these six ask now, so their boxes may go. An engine nobody ruled on, and sums, balances and movements, keep theirs |
| `surface-runtime.ts`, `document-editor.ts`, `plan.ts`, `record-with-lines.ts`, `workflow-execution.ts`, `program-answer.ts` | each door hands such a value on, or says the sentence; none passes over it |

- An app that is not shown a field learns nothing of it: it gets the general answer. The database has a list of its own and refuses too.
- The place for `width` (PARTS-2) is `absentIn` in `absent-values.ts`; nothing else reads `absentInputs`.
- **Found here:** a read that found a record by a box that went is retired without a key, and such a release could not go live. Cured in `semantic-query-gateway.ts`.

## Claims and controls (each run red and restored)
| Control | Claim |
|---|---|
| `parts1-edit-keeps-what-was-typed` | an edit never writes over a stored unit |
| `parts1-posting-keeps-no-other-unit` | goods in kg are not posted as pieces |
| `parts1-no-invoice-in-another-currency` | such an invoice is refused, never posted with the currency left out |
| `parts1-app-writes-nothing-of-it` | the database takes nothing from an app for a box that is away |

`repair-takes-the-line-quantity` names its line anew; run red and restored.

## Gates
GATES

## What meets what (merged in a throw-away tree)
MEETS

## Limits
- The currency of an invoice that a company made in Customize stays: its open amount names it. So the money test stands on the frozen design of our older invoices, without the sums of its reports.
- What was used of a payment is a row nobody makes by hand: its boxes stay.
- That all records hold the filler before a part goes is asked by slice 3. Here the wall stands alone.
- NOT RUN: a browser suite, the real sign-in, a second company, a real model, two people at once.

## Test it yourself
`node --import tsx --test test/unit/parts-away-wall.test.ts` (half a minute), then with PostgreSQL `test/postgres/parts-away-doors.test.ts` (every door, whole, away and back) and `test/postgres/parts-away-stock.test.ts` (each stock engine).
