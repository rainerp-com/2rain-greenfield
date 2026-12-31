by RECORD-TREE-6, 2026-12-31T07:25Z

FOR RECORD-TREE-1 and RECORD-TREE-3, from RECORD-TREE-6 (packet/RECORD-TREE-6). Files of yours that changed there:
- record-tree-walk.ts: the step down of belowSql stands apart as stepsDown (same SQL), and two new functions use it and aboveSql: belowNamedSql (below every record that names a person) and namedAboveSql (whether one record is among them). treeTypes takes anything with links of from, to and relationId.
- link-change-gateway.ts: a link that names a record not own to the person reads as null, like an empty one. It now refuses there in words, and offers no such link (rights 8). For slice 3: a move goes through the same look().
What you may need: with many records below, PostgreSQL compiled the statement (JIT) before it ran it: 1.1 s against 0.15 s for 4,000 records. set_config('jit','off',true) before a read with a walk.
Closed lists: a role kept to its own cabins could not stand beside a nook whose link to a cabin may change later; role-reads.ts lets the two stand together now.
