# BATCH-285 — seven finished pieces that add no grant, right or role

Status: STOP (still being joined; not all pieces are ready yet)
CI tier: pull request
Branch `packet/BATCH-285` from `packet/BATCH-283` 3f1957ef6. Integrator lane: no new feature. Critical: money (what stands on a bill), what a person may not see.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Every piece widens a block that exists (its own record names it); yes, on any record type. The join adds no page.

## Where this stands
LAST-RULES-1, FIND-AND-NOTICE-1, SMALL-CURES-1 and CANCELLED-CHARGES-1 are joined; 283's head `229fb6a5a` is merged. Their database files run now. Next: each piece the notes call READY.

## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| LAST-RULES-1 | `9660c84ed` | none, page 277 | What the supplier really charged reaches the customer's bill by itself, and only once. A figure a person typed still counts first. |
| FIND-AND-NOTICE-1 | `d2ddc79c5` | none, page 278 | One box finds a customer, a number or a thing in every list, also with one letter wrong. A company can tell a person what waits for them, with the number beside the menu. |
| SMALL-CURES-1 | `144ff6c09` | 0394 | A choice says which line it is, a button that would be refused is not shown, and a refusal says the true reason. A bill line with an account needs no kind typed. |
| CANCELLED-CHARGES-1 | `43cbb4b14` | none | A cancelled record is charged for no time after it was cancelled. Taken up again, it counts from then, and the page says so before the yes. |

## The join
- **Product files whose text is neither side's:** `reader-rungs.ts`, `projections.ts`, `customize-screen.ts` (both sides' lines, no line changed by both), `notice-source.ts` (its reader is 278; both pieces had 277); `billed-stands.ts`, `render.ts` (both sides' lines); `engine-list.ts` (`mayOpenList` asks both: whether the source opens, FIND-AND-NOTICE-1, and whether the figures may be read, SMALL-CURES-1), `surface-runtime.ts`, `component-registry.ts`, `module-runtime-interpreter.ts`, `open-item-capability-executor.ts`, `serving-gateways.ts`, `semantic-query-gateway.ts` (both sides' lines, no line changed by both).
- `company-rule-pins.json`: `targets` and `prompt` are FIND-AND-NOTICE-1's own values; `schema` and `words` were changed by both pieces and are taken from the joined tree.
- `golden-renders.json`: SMALL-CURES-1's pages with FIND-AND-NOTICE-1's address of the stylesheet; `surface-data-binding` holds them byte for byte.

## The notes
- **5, what is billed of a stopped record:** compared by meaning, nothing to change. `reviewArrearsCharges` cuts time at the moment of the cancelling; the supplier's difference is a line of the bill button (`docgen-bill.ts`, `unbilled-lines-read.ts`), and that button bills nothing on a cancelled record. Both ask the one rule `isCalledOff`, and they write different lines (`billing_charge_lines`, the lines of a relation), so nothing is billed by both.
- **6:** 283's later head is merged; main follows when 283 is on it.
