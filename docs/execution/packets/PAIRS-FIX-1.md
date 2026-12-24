# PAIRS-FIX-1 — Two parts go together whichever an owner adds first; where they cannot, the sentence says which two and what to do

Status: BUILDING (gates running)
CI tier: pending full
Branch `packet/PAIRS-FIX-1` from `packet/BATCH-263` fe176fb12, with `packet/PAIRS-1` 0a8c70cf6 merged: its list was the red. Critical by path: migration 0272. No permission, grant, account, change kind or reader rung.

## Start
- **Exists:** the stock setting derived again when stages are ADDED; `raises` in `progress.ts`; clocked time and prices that ask for an account; the words of `lineStockApprovalProblem`.
- **Missing:** the same connections in the other order or on the neighbouring form.
- **Slice:** 1, 4, 5, 6 and 3 of [the list](PAIRS-1-list.md), then the sentences.

## The two figures
| Of 9,591 pairs in both orders | Before | After |
|---|---|---|
| Refused without a clear sentence | 290 | **0** |
| Refused although the other way round works | 101 | **7**, each for a named reason |

560 refused orders are 347: 216 opened, and 3 that PAIRS-1 took for working were found refused. The seven stand in the list and in `part-pairs.test.ts`.

## What changed
1. **Stock, then stages** (florist, machine shop). `declareLifecycle` derives the stock setting again. Both orders give the same design, compared whole.
2. **Approval of edits, then a button or price** (builder, studio). The new action is a copy of Edit without its approval. Edit keeps it.
3. **Approval on an order that takes stock** (workshop, clinic). The form asks in which stages Take works, with nothing chosen. Approval and answer are one change set; the approver reads both; both go live or neither.
4. **Bill lines that choose their account** (garage, print shop). "Bill lines" and "Bill what was taken" ask for one of the accounts the bill allows. Form, assistant and approver's text say it.
5. **Deliveries counted per line** (tent hirer, wholesaler). Bookings, price publishing, charges, billing buttons, clock and log stand beside counting, by name, on the order side only.
6. **Sentences.** `refused-words.ts` says the engines' rules in words, with the names; the rules themselves stay for tests and logs. A compiler refusal is shown as its sentence, its record under "Technical details". The step form says what is not in its list and why.

**Why there is a migration, though the design said none:** staff review shows a change without storage only when 0235 lists its exact shape, so the pair of (3) could be saved but not sent. 0272 adds that one shape: an approval put on, without a named approver, and the stages of the same record. It grants nothing. Naming the approver is a second change; the form says so.

## Claims
1. The ordered quantity never goes below what was delivered, whatever stands beside the count; two deliveries at once never exceed it.
2. Each part does to books, stock and bookings what it does alone, to the cent and the piece, and all of it is taken back. The bill is on the account that was chosen.
3. The same bill pressed by two at once is one bill; the same log press twice is one entry. A delivery of another company cannot name the order.
4. Stock does not leave before the approval unless a person said so and the approver read it.
5. A reviewer is shown only the exact pair; seven altered ones are not shown.
6. A slip prepared before the stages existed is neither lost nor taken twice, through a rollback and the same change again.
7. An app without these parts keeps its bytes.

## Controls (`test/evidence/PAIRS-FIX-1.expected-red.json`)
@@CONTROLS@@

## Gates (Node 22.22.2, PostgreSQL 16)
@@GATES@@

## Open points
- **Take in an end stage.** An order that takes stock in every stage does so when Done or Cancelled too, as it always did when the stages came first. Not changed here.
- **An older runtime** refuses to load a design with counting and one of the named writers together (`PROGRESS_PROJECTION_CONTRACT_MISMATCH`). Tried with the code of PAIRS-1 on such a design: refused. It fails closed, with no rung.
- Prices can be published on an agreed order whose edits need an approval, when the price came before the stages. That was so before.
- Tax and customer links stay the owner's (list 1.2, 1.7), and so does the silent posting gap (list 3.1).

## Decisions
- The pair parts answer a question the form asks (the account, always the one that is not the default). They do not answer the one about Take: 71 such orders count as refused with a clear sentence.
- A control of PAIRS-1 and four older ones follow their lines. Tests of LINE-HOST-1 and the block matrix now say that a counted order takes a clock and a log.
- `part-pairs-world.ts` dated bills by the UTC day: red every evening in Edmonton. It uses the company's day now.

## Test it yourself
1. In a test company make Orders with lines and a stock item; let the lines take stock; then add stages. It works now.
2. Customize, "Approval of a move", Orders: Agree. The form asks where Take works. Answer, save, send, and read both sentences on Decisions.
3. `node --import tsx --test test/unit/pairs-fix.test.ts`: 13 pass in under a minute.
