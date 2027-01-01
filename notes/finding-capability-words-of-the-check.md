by RING-1, 2027-01-01T06:46Z

FOR CHECK-JOIN-2. A red that nobody named: test/unit/fab-gaps-3-s1.test.ts, "every capability the code base registers has a row", is red on packet/RING-1 (seen on 69dbc7e6d7) and green on BATCH-307 at 955b5576ec. It reads the text 'northstar.ledger:capability.ledger_' as a capability of its own. That text stands in config-blocks-ledger.ts line 46 and config-blocks-papers.ts line 48, which came with CHECK-JOIN-1; on packet/CHECK-JOIN-2 b4f5b62576 both lines still stand (read, not run there).
Cure: end the constant before the dot, as books-acts.ts line 125 does (`${LEDGER}:capability.ledger_${name}`). RING-1 does not touch these two files, so that the join has one cure and not two.
