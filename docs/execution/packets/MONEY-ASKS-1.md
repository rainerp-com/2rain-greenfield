# MONEY-ASKS-1 — a deposit is held only up to what the work is worth, and Void asks why and what becomes due again

Status: DESIGN (building)
CI tier: pending full
Branch `packet/MONEY-ASKS-1` from `50bda0f31` (batch 270 before its merge). PROOF-2 rows MAKE 32 and REPAIR S38.

## Design

**What exists.** (a) A hold is a target issue whose only counter is held money (`holdsMoney`, `open-item.ts:302`), written by `#issueTarget` and reviewed by `#reviewVisibleDraft` (`open-item-capability-executor.ts:2980`, `:2160`); it compares with the receipt only. (b) Void takes exactly `{}` (`:686`) and `open_item_mark_supplied` (0262) sets `released_at` on every billed line of the document. Every billing button, the time and rent engines and "Ready to bill" read a line that is issued and not released as billed.
**No block found** for "not to be billed" and no unmerged branch with one (searched the records and branches). MARK-SENT-1 (0243) is the pattern for an action derived from another action's own right.

**(a) Deposit, the cure.** Before a hold is reviewed and again when it is written, under one lock for the record it is for: held now (live holds, not void) + this hold may not pass what the record is worth.
- *Worth* is only what the release says is billed at an agreed amount: the lines a "Bill lines" button bills (whole or in shares), of the record itself and of live records linked to it. A plain number or an unrelated money field is never guessed to be the price.
- *No amount:* no such line, a line without an amount, another currency, work billed by time, by what was taken or by a price rule, or an invoice type with sales tax (the worth is before tax, a deposit may be with it). Then as today, and the review says so and why.
- Worked: 10,000.00; hold 10,000.01 refused, "at most 10,000.00". 1,800.00 held; 8,200.01 refused, "at most CAD 8,200.00 more"; 8,200.00 goes through. Release and void a hold: its amount is free again.
- Who may not read those lines reads the refusal without figures.

**(b) Void, the cure.** `arguments` may be `{ reason, again: 'bill' | 'notBilled' }`.
- `bill`: as today. `notBilled`: the lines stay issued and unreleased, so every button and engine goes on reading them as billed; no second rule anywhere. A new table keeps reason, person, day and choice.
- "Bill it again" (derived from Void, under Void's own right, on a void document marked so) releases them as Void would have, with a second row for who and why. Nothing is posted by it.
- `notBilled` only for a customer's invoice that carries lines a button or an engine made; a line typed by hand never comes back by itself and the page says so.
- The books are the same for both: the invoice is reversed. 182.00: bill, the next press makes 182.00; notBilled, the next press makes nothing; after "Bill it again" 182.00.

**Doors.**
| Door | Holds how |
|---|---|
| Void on a page | asks reason and choice, shows each line that becomes due, then the yes on exactly that |
| Assistant | the plan is refused without a reason, and without the choice where lines become due; the card names the lines |
| A step of another press (held money used at once), a workflow, `{}` from an older client | `{}` stays valid: bill it again, no reason stored |
| Hold: page, assistant, API | the same check in the engine, at review and at writing |

**Migration 0304** (unavoidable: the mark must live beside the billed lines): two append-only tables, `open_item_mark_supplied` restated from 0262, one function that writes the void's words, one that bills again, readers. No role, permission, account or table grant; EXECUTE for the application's login only.
**Stays as it is:** what Void refuses (paid, credited), its journal, numbers, a void without lines to bill, a deposit used on a bill.
