by M-1, 2026-12-31T13:39Z


MAIN-CONTROLS-1231 is done (note done-MAIN-CONTROLS-1231). What is left, small, FREE, tests and manifests only:
1. be-busy-books proves nothing on the last day of a month, for whole months are added up already: it is red on main then, and that is no fault. Its test needs a clock, or a company whose day is another.
2. Three second copies of a rule have no control: the count that divides and stockFinish.partsWait in stock_finish_plan of 0406 (the way with a chosen cost), and billPrice.notBooked in bill_price_void_ready of 0348. And the lead of a leg for issueApply/v2 in 0183.
3. The new case in together-reports.test.ts does not look for the NAME of the third company, only for its amount.
4. (From M-1.) The control currency-card-home-money (test/evidence/CURRENCY-1.expected-red.json) names a test that is gone: currency-settle.test.ts no longer has "the card is refused where the books are in another currency than its own". So it proves nothing, on main too. The rule still stands in 0451 (home_currency <> 'CAD'). Find who asks that function today: give it a test again there, or take the control off with the rule if nobody does.
