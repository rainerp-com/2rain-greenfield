# PAIRS-FIX-1 — Two parts go together whichever an owner adds first; where they cannot, the sentence says which two and what to do

Status: DESIGN (building)
Branch `packet/PAIRS-FIX-1` from `packet/BATCH-263` fe176fb12, with `packet/PAIRS-1` 0a8c70cf6 merged: its list is the red. Important; Critical where a step moves money or stock.

## Start
- **Exists:** `redeclareLineStock` derives the stock setting again when stages are ADDED; `raises` in `progress.ts` lets a button that makes another record through; the approval form has the words for stock (`lineStockApprovalProblem`); clocked time and prices ask which account a bill line takes. No unmerged branch connects any of the pairs below (searched: `reopenMoves`, `posting seat`, `lineRoleFieldId`).
- **Missing:** the same connections in the other order or on the neighbouring form.
- **Slice:** 1, 4, 5, 6, 3 of PAIRS-1-list.md, then 9 to 12 where small, then the sentences. Not 2 and 7: only the sentence.

## Design
1. **Stock, then stages** (florist, machine shop). `declareLifecycle` ends as `extendLifecycle` does: every stock setting of the record is derived again from the new stages. Take works in every stage, as it does when the stages came first. No hold is invented. Expected: the two orders give the same application.
4. **Approval of edits, then a button or price** (builder, studio). The new action is copied from Edit; the approval is taken off the copy, as the condition of a button already is. Edit keeps its approval. The result is byte for byte what the other order gives today, so nothing is allowed that is not allowed now.
5. **Approval on an order that takes stock** (workshop, clinic). The form asks the one missing question on the spot: in which stages does Take work, and which of them may take before the approval. Answered, it writes ONE change set of two existing members: the approval, then `extendLifecycle.stock`. Unanswered, it is refused with that question; a typed change and the assistant get the same words, not `lineStock.approval`. Nothing is ticked beforehand. The gate itself stays as strict.
6. **Bill lines that choose their account** (garage, print shop). "Bill lines" and "Bill what was taken" offer such bills and ask for the account among those the bill allows; no account is chosen silently. The button's member already carries `role`; nothing new is stored, no account is added.
3. **Deliveries counted per line** (tent hirer, wholesaler). `bindProgress` refuses every capability writer on a counted type. What it protects: the ordered quantity and unit, the line's parent, and the counted state of the delivery. Allowed by name, and only on the ORDER side: bookings, price publishing, charge generation, billing buttons, clock, work log. Each writes its own tables, or fields of the order that are none of the four. On the DELIVERY side everything stays refused as today. A capability nobody named stays refused.
   Proof wanted: count, book, price, bill, clock and log on one order on PostgreSQL; the ordered quantity can still not go below what was delivered; two deliveries at once never exceed it.
9 to 12. One button for each kind, credit notes, steps of steps: the sentence, unless the connection is a few lines.

**Sentences.** Each names both parts by their labels, says why in one clause and what to do. A compiler refusal reaches the person as its sentence, not as "the compiler refused" with JSON. A test refuses engine words, bare codes and IDs in every sentence of the list, so the figure stays at 0.

## What does not change
No migration, no reader rung, no permission, grant, account or change kind. A runtime from before this packet refuses to load a design with counting and bookings together (`PROGRESS_PROJECTION_CONTRACT_MISMATCH`): it fails closed and says so, as with SUPPLIER-CREDIT-1. An app without the parts compiles to the same bytes: release digests before and after.

## Asked of the reader
1. Is the named list in 3, order side only, the right line? 2. Is failing closed enough for an older runtime, or is a rung wanted?
