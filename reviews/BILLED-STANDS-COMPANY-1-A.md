Verdict: REVISE
426f13120cc2907329c4eb3dbb8b6bbc4ac0b75f

426f13120cc2907329c4eb3dbb8b6bbc4ac0b75f from 0ec2b008cc

Independent Git read of the bill, job, agreement, supplied line, credit, number and draft paths. I ran no tests. The parent is checking bookings_of_records and time charges separately. The narrower question about company scope would miss collisions across types within the company.

## Must

1. At billed-stands.ts:361–417 and 509, whatStandsOf scans every invoice type with lines. A line in a second type under the same company can have the same ID as a real issued line. If the second one is a credit or payable, others contains the ID and billedLines omits the real debt. If it is a void invoice, it can replace the amount with zero. A credit whose target type is different can also be subtracted from the first. The supplied-lines primary key in 0082 covers the supply table alone. It cannot make a line ID unique across application tables. Use the trusted company, supplied header and line together, and the exact type wherever available. Match credits to their declared invoice type. Where the type is still ambiguous, stop before treating the work as settled. Check invoiceNamed in docgen-invoiced-guard.ts:428 for the same issue before naming a bill.

2. At press-steps.ts:1890–1920 and 1990–2042 the receipt yields an item and line ID from 0362. Both can also belong to a draft of another type in this company. The loop can then remove lines on two drafts and remove both headers. Even without the line match the issued case takes a number before confirming the row belongs to the receipt. Resolve the correct pair before planning any removal or naming any record. Refuse ambiguity. Show a same-company twin pair and the surviving unrelated draft.

3. In bill-rules-read.ts:130–204 and 436–454, standingOf discards the child type in lines.set(id) and billedBeforeTotal reads sources[0].recordId alone, then groups by item ID. A different child type with the same number could substitute a different mark. Similarly billed-stands.ts:478–494 joins an asked share by ID and restOf:588 groups on that ID. Keep the type of a share source or refuse where two types match. Include a twin that would change whether an agreed total covers a line.

## What held

The ordinary tenant and environment checks now include the correct company on child traversal, draft locks, changed marks, ordinary debt and credit joins and a receipt's supplied claim. The company's credit controls target each side independently, and the claim control binds ownership of the supply itself. Keep them. Shared records retain their declared identity.

For the owner. Receiving less than a full credit must still prevent cancelling the billed work. A different kind of paper with the same number must never release that protection or be taken off with the original draft. This change adds no right or login.
