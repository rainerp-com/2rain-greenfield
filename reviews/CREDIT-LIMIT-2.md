Verdict: ACCEPT
3911908c0592d56dff20f126ce95fd34b42edd0d (the design only; the rulings below are binding and stand above the text)
# CREDIT-LIMIT-2: design read (orchestrator, 24 December)
GO ON BUILDING. One module for the figures, one lock for each customer, the second action with its own right and a reason, and "stops when it cannot be known" stand. Read from the design only; the code was not run.

BINDING
D1. NOT accepted: "a later change of amount or customer is not asked again". An order of 100.00 is agreed and then edited to 10,000.00: the limit would be a decoration. While a record counts as agreed, a save that raises its counted amount or changes its customer is asked by the same rule under the same lock; one that lowers it never is. If the ordinary edit cannot ask, the change that adds the rule is refused while an agreed stage lets the amount or the customer be edited, and says what to do. Lines added, a button that adds lines and a linked step count as edits. Tests and a control.
D2. Nobody may be stopped only because the rule was added. The built-in customer's limit is 0 for "none" today, so reading 0.00 as "nothing on credit" would stop every such customer's next order. What stood at 0 before the change means "no limit" afterwards as well; only a 0.00 a person enters after it means nothing on credit. Show how you tell the two apart (for example, 0 becomes empty when the change goes live), and the approver reads how many customers it touches. A test with ten old customers at 0.
D3. The person who lets it through does it for the figures they saw: if they changed since, the press asks again. Letting one record through does not raise the limit; it counts as agreed work from then on.
D4. Agreed work: a record that is cancelled, archived or lost leaves the sum at once; one billed in part counts only its rest; a deposit invoice of the same record is not counted twice with the work it is for. Exact tests for the last one.
D5. Company B and an app that has only built-in orders: byte for byte as today, D2 included.
