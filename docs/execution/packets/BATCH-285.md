# BATCH-285 — seven finished pieces that add no grant, right or role

Status: STOP (still being joined; not all pieces are ready yet)
CI tier: pull request
Branch `packet/BATCH-285` from `packet/BATCH-283` 3f1957ef6. Integrator lane: no new feature. Critical: money (what stands on a bill), what a person may not see.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Every piece widens a block that exists (its own record names it); yes, on any record type. The join adds no page.

## Where this stands
LAST-RULES-1 and FIND-AND-NOTICE-1 are joined. Their database files run now. Next: each piece the notes call READY.

## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| LAST-RULES-1 | `9660c84ed` | none, page 277 | What the supplier really charged reaches the customer's bill by itself, and only once. A figure a person typed still counts first. |
| FIND-AND-NOTICE-1 | `d2ddc79c5` | none, page 278 | One box finds a customer, a number or a thing in every list, also with one letter wrong. A company can tell a person what waits for them, with the number beside the menu. |

## The join
- **Product files whose text is neither side's:** `reader-rungs.ts`, `projections.ts`, `customize-screen.ts` (both sides' lines, no line changed by both), `notice-source.ts` (its reader is 278; both pieces had 277).
- `company-rule-pins.json`: `targets` and `prompt` are FIND-AND-NOTICE-1's own values; `schema` and `words` were changed by both pieces and are taken from the joined tree.
