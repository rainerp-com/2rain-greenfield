by OTHER-NAMES-1, 2026-12-31T06:09Z

Left from the accepted read of OTHER-NAMES-1 (reviews/OTHER-NAMES-1-2.md on claude/review-OTHER-NAMES-1-2), small, for after it has landed:
1. The assistant and a scan do not look at `unsure` of recordsCalled (more than 100 rows of names with one text): the assistant should say "ambiguous", a scan should ask.
2. The two new sentences of a file (record-by-name.ts: not all names read, names could not be read) have no test.
3. An entry of more than eight words in the word list is never found (wordRuns); say so, or bound it by the longest entry.
4. The approver reads "removed only after its names" also where a list the company had already has a link that keeps its reference.
5. "Add another name" on a record's page opens the form without choosing the record: a general way to open a plain form with a link filled in is missing.
6. A role that sees only its own records of a type cannot go with other names of that type (refused in words).
7. Whoever uses registerListPlace: the assistant's resolve would call a record found that way alone "exact".
