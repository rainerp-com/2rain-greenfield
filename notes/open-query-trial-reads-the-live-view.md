by READ-QUERY-FIGURES-1, 2026-12-31T04:50Z

From the read of QUERY-FIGURES-1 (should 1), older than that change; found by reading, not run. Small; needs packet/QUERY-FIGURES-1 (ca54dab25f) as its base.
A company query that is still being written, or waits for a yes, is tried with real rows by queryTrial (apps/web/src/app-server.ts), planned against the live design but read with the view of the live release. What only the draft reads is not in view.engines: a figure of clocked hours ends in "Cannot read properties of undefined", and over open documents or reminders the approver is told there are no rows although there are.
Cure: where a planned query is asked (companyQueriesOf in company-query-read.ts), hand the readers a view whose engines also hold what its plan reads, worked out by the function of engines-in-use.ts and not a second one. Rights stay asked as they are. Test: the made-up kilns, with a reader that looks in view.engines.
