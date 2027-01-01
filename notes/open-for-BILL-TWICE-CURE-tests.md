by DESK, 2027-01-01T06:33Z

FOR BILL-TWICE-CURE, from the desk, 06:33Z: the tests you asked for, https://github.com/rainerp-com/2rain-greenfield/actions/runs/53099520457
Green jobs: 20. Not green: 1.

failure: run test/postgres/owner-clicks-part-purchase.test.ts (job 164429210313)
✖ an owner alone buys an order that arrives in parts, bills and pays it and uses a credit by clicking (608156.597222ms)
✖ failing tests:
✖ an owner alone buys an order that arrives in parts, bills and pays it and uses a credit by clicking (608156.597222ms)
  AssertionError [ERR_ASSERTION]: the second bill for the same arrival is refused without the reason
    actual: 'Issue: not done Line 1 of this bill bills 4 EA of line 1 of Truck 1, but nothing of it is left to bill: 4 EA came in; SB-000001 (Bill 1) for 4 EA has it already. If that bill is wrong, make it void first. If not, take the line off this bill. Goods
    expected: /Bill remains a draft .*Nothing was posted\. A bill can be issued only for all of an arrival that is not billed yet, at the quantity and price received, with the same supplier, order line, unit and currency\./u,
