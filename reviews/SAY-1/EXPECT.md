# READ-SAY-1: what I expect, written and pushed before the check ran

The company: calendar set, books begun, an account for every kind asked, stock outside the books. Invented trade, invented names. `designs.ts` makes each.

| Design | Engines | Right? | What the engine does (from its code) | What the check ought to say | What I think it says |
|---|---|---|---|---|---|
| R1 jobs billed by a button, money used on the bills | billing, issue, use | right | goes | nothing found, or not known by reach | nothing found on those acts |
| R2 a supplier's bills, payments, credits of lines | issue, credit, use | right | goes | the same | the same |
| R3 goods that come in at a cost, taken in by a keeper who may also read stock movements; supplier's bills | goods in, issue | right | goes, for the owner and for the keeper | the same | the same |
| R4 invoices that need a yes before Issue, money and its use | issue, approval, use | right | goes after the yes | the same | the same |
| W1 as R1, but the button is there only on a closed job, and holds its line only while the job is open | billing, issue | **wrong** | "Bill it" goes; Issue of every such bill is refused (`suppliedFence`, stage): nothing leads from Closed back to Open | a fault at Issue, or not known by `holdStateIds` | **nothing about it**: `holdStateIds` stands under "quiet" |
| W2 as R3, but the keeper may not read stock movements | goods in, issue | **wrong** | "Receive stock" is refused for the keeper: goods at a cost ask for every read of `costReads`, and only goods that go out have a tick instead (`withTick`) | that the keeper cannot do it | **the keeper can**: `sees` names lines, ware, place and order only |
| W3 jobs with credits, the day of the bill left off its form | billing, issue, credit | **wrong** | Issue refused, `openItemPost.documentDateMissing` | a fault, by that name | a fault |
| W4 supplier's payments, with a check of the company's own: the amount has to be below nothing | issue, use, a check | **wrong** | every Issue of a payment is refused, `openItem.amountNegative` | a fault, or not known | **nothing found**: the need is a "limit", which nobody holds against a check |
