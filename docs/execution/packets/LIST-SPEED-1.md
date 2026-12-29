# LIST-SPEED-1 — a list with worked-out figures is fast on 10,000 records, for any record type

Status: BUILDING
CI tier: pull request
Branch `packet/LIST-SPEED-1` from main `5d5a975ddf`. No right, role, grant or migration.

**RULE ZERO.** No block is added: the one statement every List is read by is made faster, so built-in lists and those a company makes in Customize gain alike. Proof on a type no code names: kilns.

## Measured first (sandbox, 10,000 records, 1,500 used, 15,000 lines, EXPLAIN ANALYZE)
| Cause | Seen in the plan |
|---|---|
| each figure is looked up apart for each record, and each time the whole table of lines is read | 3.3 ms for one figure of one record, up to 6 figures |
| a link was compared as text, so its index could not answer | "Seq Scan", 16,012 rows thrown away for each figure |
| the index of a text that holds an ID (item on stock, on order lines) is on its folded copy, which no figure asked | the same |
| **not in the brief:** company separation is judged before any function that could tell something of a row, and turning an ID into text is one, so even the right words kept the index away | the same table, one word changed: read whole, or by index |
| a later page works out the figures of every row before it | 194 s for the last page, 1.9 s for the first |
| one figure used in three others was worked out four times | the same step four times in the plan |
| rows and count each ran the whole statement | 43 s and 36 s |
| a search folded every number and choice through the alphabet of all languages | 0.1 ms for each, 10 s for 10,000 items |
