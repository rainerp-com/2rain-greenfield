# BILL-CONTROL-1 — What a supplier's bill must pass before it is paid

Status: BUILDING
CI tier: pull request
Branch `packet/BILL-CONTROL-1` from 462244ce2 (`packet/BATCH-283`). Critical: money, rights. Invented names and amounts only.
**RULE ZERO, the test.** Which blocks make this? The approval of an action (`requireApproval`), the ticked rows (`settle`), the money block (refund or hold of a credit) and the list with its file. Can a company build the same without us? Yes, in Customize, on every record type these blocks stand on: no code names a supplier's bill.

## Where this stands
Design written. Next: 1 and 2 (one widening), then 3, then 4.

## Start: what a company can make today
| Point | Today | Missing |
|---|---|---|
| 1 Price too high | Nothing. `document-tolerances` is read only by an exact comparison no page opens, and its right (`document_tolerance_configure`) is held by nobody | A limit for a line's figure against the record it links to |
| 2 Approved before paid | Approval by amount, but only on an action a person moves by hand. Issue is the act of the books, so the form does not offer it (`move-approval-draft.ts`, `open-item.ts` 1590) | The approval on an act of an engine |
| 3 Money before the bill | A supplier payment can be issued with no bill and used later, in parts. It stands on Payable; the held-money block knows customers only | The same block for a supplier's side, and the account named |
| 4 List for the bank | A list has columns, order and CSV; the supplier's field can be a column of a linked record | Which payments were one run; the form of a date |

## Design
- **1 and 2 are one widening of the approval.** It may stand on Issue of any open document. The yes is bound to the stored document and its lines, is used up inside the issuing transaction, and the one writer of states refuses the move without it. A draft is not owed, so what nobody approved is not among what is paid.
- **An approval may also be asked because of a line**: a figure of the line against a figure of the record it names (one or two links away), over by more than a percentage or an amount. The approver is a role or the owner, as for amounts; the reason is required. The right is the approval's own Approve right: no new kind.
- Nothing of what is posted changes.
