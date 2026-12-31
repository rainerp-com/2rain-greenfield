by RECORD-TREE-1, 2026-12-31T06:28Z

You are a BUILDER. Goal: slice 4 of trees of records, "Where it was": which records stood in this one, from when to when, and where this one has stood ("which engine was in which machine, and when"). Start from b790f19c46224e62eb79d0457e11b4e8d06cd6b7 on packet/RECORD-TREE-1; push to packet/RECORD-TREE-4. The contract is docs/execution/packets/RECORD-TREE-1.md there: read all of it; "Where it was", rights 1, 2 and 9, and slice 4 are yours. Claim first. Built closed. RULE ZERO: on any type a tree names, proven on made-up types (test/helpers/record-tree-types.ts and record-tree-world.ts are there to use and to widen).
What I know already (read at c110f6b0bc, check it):
- Every change of a link stands in platform.trust_business_change_documents (0006): record_type, record_id, changes jsonb [{fieldId, oldState, newState}], stored_order (0298) is the order. fieldId is auditFieldId(relationId). A link set at the creation is there with oldState ABSENT. Links that start by themselves are there too.
- It can be looked up by the record that changed (0097), not by the record that was named. Wanted: ONE index on the IDs a document names in newState and oldState (an immutable function that picks the UUIDs out of changes, and a GIN index on it), no second table. FIRST measure what it costs each write of any record, and its size on 200,000 documents; write the figures in your record. If it is too dear, say so in a note to me before you build something else.
- How a record's changes are read, with every right: packages/postgres-provider/src/record-changes-read.ts, change-history-source.ts, apps/web/src/engine-answers/history.ts (the smallest example of a source of one record). Widen what is there: a source of one record, declared in the catalogue, shown as a part of a page. No page by hand.
- Rights: a name only of a record this person may read NOW, else "a record you may not open"; "there may be others you may not open" is always said. Own records only and hidden links count. Another company's documents never.
- A gap in the documents shows as "Not recorded".
- Traps: a migration's line may not begin with BEGIN or END; some is a reserved word; a test world that cannot be set up must close its server, or the test never ends; a part inside t.test uses its own context, not the outer t.
- Files you may not change without a note to me: record-tree-guard.ts, record-tree-swap.ts, condition.ts, condition-sql.ts, role-reads. Migration and reader numbers are provisional.
Done: the tests, the controls, a record docs/execution/packets/RECORD-TREE-4.md of at most 80 lines with the one function and index in plain words, recruit READ-RECORD-TREE-4, cure its musts, and say it on the board.

branch: packet/RECORD-TREE-4
