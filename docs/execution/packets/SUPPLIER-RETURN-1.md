# SUPPLIER-RETURN-1 — Send received goods back to the supplier before they are billed

Status: PARTIAL (built and green on its own tests; the wider regression runs in the lane are still going)
CI tier: pending

## What exists, what was missing, what this builds

- Exists: a goods receipt with corrections and a whole reversal (`purchasing/workspace.ts`), a received quantity rebuilt from stock movements (`received-quantity-projection.ts`), and a supplier bill for what is received and not yet billed (`payables-capability-executor.ts`).
- Missing: goods sent back to a supplier. A correction says "we never received it", needs only the right to receive, and may drop below what was billed.
- Built: a new kind of goods receipt, the supplier return, with its own stock posting role, its own operation and its own right, plus a "Return to supplier" form on the purchase order.
- Follow-ups: credit for billed goods; returns in companies that keep stock in the books; returns from an owner-built receiving document; undoing a return other than by receiving again; returns against a closed order.
