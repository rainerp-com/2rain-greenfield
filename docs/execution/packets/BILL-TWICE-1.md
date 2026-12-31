# BILL-TWICE-1: one delivery is billed once, also where the stock is outside the books

Status: BUILDING
CI tier: pull request
**For the owner.** A supplier's bill can no longer be issued for goods that another bill has already. This now holds in every company; until now only a company with its stock in the books was protected.
Example: 10 pieces came in at 5.00 and bill OB-1 of 50.00 was issued. Somebody drafts a second bill of the same 10. Before the yes the program says: “nothing of it is left to bill: 10 EA came in; OB-1 for 10 EA has it already. If that bill is wrong, make it void first. If not, take the line off this bill.” Nothing is booked.
Another price is no fault: it is told before the yes, with both figures. Bills that stand twice today stay as they are, and the page of the delivery names them.
**What people who work today notice:** a second bill, a line twice, or more than came is refused at Issue; a bill cannot be issued before its goods are received; a bill at another price has one more sentence. No new right, table or migration.

Branch `packet/BILL-TWICE-1` from b058cad449 (`packet/BATCH-304`). Critical: money. Invented names and amounts only.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? It is a check of an engine and brings no page or button. The notice on the delivery is a source in the shared catalogue (`engine-sources.ts`), which every block can place, move and take off. No type is named.

## The fault, run on b058cad449, stock outside the books
Two bills of one delivery, a draft made before the first was issued, a third at three times the price, one bill with the line twice, 10 billed where 4 of 10 had gone back, and two people at one moment: **all went through.** The review said a total only. Inside the books the same were refused, but only as `stockLineExpense`, which speaks of an account.
What warned already: the page of a draft tells what other issued bills have of the line, to who may read them; "the same paper is never taken twice" only where a company chose it; a limit "because of a line" (BILL-CONTROL-1) only where a company set it. None of these stops an Issue by itself.

## The rule in five lines
1. For each arrival line a bill names: what all issued bills that stand say of it, of every type of bill, this one included, less what the supplier credited by quantity for goods sent back, is at most what came in less what went back.
2. The bills' own lines and the movements of stock are the only truth. Nothing new is stored, so older bills count too.
3. It is asked before the yes, and again in the transaction that issues, under the bill's lock, the turn of the number series and one turn for each arrival line.
4. Beyond it the Issue is refused: which bills have it, how much, what came and went back, what is left, and what to do.
5. The line is found by what the design declares of the bill's lines (`stockLines`: the link to what arrived, and the quantity), in both worlds alike.

## Decisions
- **Another unit** is never converted. One bill alone may use its own unit, as today; a second line of that arrival line is refused until all are in the unit of the arrival.
- **An ordinary credit note** says no goods, so it frees nothing: it could be for something else. The way on is to take it off the bill, make both void and write the bill again. A credit for goods sent back counts by its quantity.
- **The supplier bills more than came.** Today a person issues the bill for what came; goods still to come are billed with their own delivery. The refusal says so. No way around was built.
- **The price.** Inside the books, where a company chose that a bill may say another price, the review tells both prices and books the difference; without that choice such a bill is refused. Outside, the same sentence is told and nothing is booked. The figures are the price the goods came in at and the billed one, as inside; the ordered price stands on the page of the draft, as before. Who may not see a price reads that it was not compared.
- A bill whose goods are not received yet is refused in both worlds; before, only inside.
- Bringing in an old open bill (carry-in) asks the same rule.

## Roads pressed
By hand; a button of the arrival; one press that makes order, arrival and bill and issues it; a yes given before the other bill, by the doors of pages, API, assistant, workflow and system. A file cannot issue at all ("unavailable for import"); what it drafts meets the rule at Issue. A bill read from a paper is a draft like these. **Not pressed separately:** a program of a company's own, ticked rows and a repeating plan; read in the code, all end in the same `#issue`.
