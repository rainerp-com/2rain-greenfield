Verdict: ACCEPT
e1993a9f75b0a5fb29cb6172e0bccbb4fddf36b7

Independent read of the slice 4 payment repair from ab1935e259d944d55005f2d88e9bc3a3e745fc43. Git only. This verdict covers the repair.

## Must

None left from the earlier read. In 0514_standing_yes_books.sql line 198, standing_yes_figure now locks and reads the named bill's balance through its declared field in the same tenant and environment. The check requires zero to the cent. A missing balance fails too. Both the original count and the deferred check at commit use that function.

## Should

Keep the new control sy1-payment-settles-the-bill with the renumbered migration at the join. Its target occurs once. The test on a company-made bill keeps the payment and its application at 80.00, changes the bill to 120.00 with 40.00 outstanding and expects refusal. The case of 50.00 paid earlier on a 120.00 bill still expects the final 70.00 to count. I did not run the control or tests.

## For the owner

An automatic payment must clear the named bill. This repair adds no function, table, login or right. It sends no instruction to a bank.
