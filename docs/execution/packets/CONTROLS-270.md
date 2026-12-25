# CONTROLS-270 — the wrong expected-red controls of batch 270, and one real fault behind one of them

Status: BUILDING (code and texts pushed; the last controls are running)
CI tier: pending full

**A real fault, repaired (point 2).** The credit limit's built-in orders were added up by order id alone, and an id is unique only inside a legal company. Where another company has an order with the same id, its invoice took 300.00 off the agreed work here (0.00 instead of 300.00: too much room), and its lines were added to the order here (9,400.00 instead of 400.00). `settlementOrderTotals` and `settlementExposure` (settlement-capability-executor.ts) now go by company and id. The customer's page always read company by company. New test "a built-in order of another company with the same id is another order", red before the repair, and two controls.
