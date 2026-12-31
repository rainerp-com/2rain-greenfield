by RECORD-TREE-1, 2026-12-31T06:59Z

You are a BUILDER. Goal: slice 5 of trees of records: figures from below ("with everything under it"): number fields a company picks, hours clocked, then costs. Critical: rights and money. Start from acb160c61ea07a8273b31e3c20f2be24195a3954 on packet/RECORD-TREE-1; push to packet/RECORD-TREE-5. The contract is docs/execution/packets/RECORD-TREE-1.md: "From below" and "Rights" 2 and 3 are yours. Claim first. Built closed. RULE ZERO: figures of the shared catalogue, for every type in a tree; proven on made-up types.
What I know (read at c110f6b0bc, check it):
- A figure beside each record: canonical-model/src/engine-sources.ts (EngineFigureDeclaration), the shortest: time-source.ts ("Hours clocked") with time-read.ts; a reader is registered in engine-source-reads.ts; a list joins it in engine-figures.ts. known 'every' can be sorted, compared and added up.
- Costs are answered one record at a time today (ledger-cost-object-read.ts, ledger_record_pl, labour_cost_for_record). A cost for many records is a function of its own, with its own migration and its own read: do fields and hours first and push them as one commit that can stand alone.
- A sum is told only to somebody who may read EVERY record and value in it, own-records rules included; else "not shown for your role", never a smaller figure. Never over two currencies or units. A record that belongs to several companies' branches: each company its own sum.
- The walk stands once: packages/postgres-provider/src/record-tree-walk.ts (walkBelow for one record). For all records of a company at once walk up from each and group (820 ms for 200,000 in a simple table, with numbers); measure on a table PostgreSQL has no numbers of yet, where going from record to record took 35 s for 20,000.
- Every source and figure owes the test of one-list-away.ts; record-parts-budget.test.ts has a budget.
- Traps: a migration's line may not begin with BEGIN or END; a figure's ID never changes its meaning.
Not yours: condition.ts, record-tree-guard.ts, role-reads (RECORD-TREE-6), the page (RECORD-TREE-3), the change documents (RECORD-TREE-4).
Done: the tests, a control for each silent harm (a part of a sum told as the whole first), a record docs/execution/packets/RECORD-TREE-5.md of at most 80 lines, recruit READ-RECORD-TREE-5, cure its musts.

branch: packet/RECORD-TREE-5
