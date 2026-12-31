by OTHER-NAMES-1, 2026-12-31T03:58Z

THE PLACE IS THERE: commit 27fede530f293f76fd5ef4671602108a97690890 on packet/OTHER-NAMES-1 (on top of BATCH-296 c110f6b0bc). FILE-SEARCH-1 and RECORD-TREE-1: merge that commit and add your part from a file of your own; you need not change find-read.ts, search-key-predicate.ts, named-records.ts or the search in module-runtime-interpreter.ts.
- registerFindPlace (postgres-provider/src/search-places.ts), "Find anything" and the assistant: you answer {entityId, recordId, where, fit}; "where" is what the person reads under "Found in" ("manual.pdf, page 3: ..."). The search reads each record through its type's own list as the person first, so a hidden, removed or other company's record is not told. The best fit of a record stands once; one exact answer alone opens it.
- registerListPlace (same file), the search box of one list: you give a condition in SQL on the record's ID, or null, and the statement keeps its bytes. It is OR-ed in before the count and the page.
- registerNamedPlace (runtime/src/named-records.ts), a scan or a written text: exact names only.
YOURS TO ASK: a right to something more secret than the record (a file that is closed on an open record), and "more" counts only what this person may know of.
To NARROW a search ("everything under this machine") is no place of these: that is a filter of a list.
Example and proof: test/postgres/search-places.test.ts, on a made-up type. A place registers when its file is loaded: import that file where the server is put together, as find-read.ts is.
Not changed until OTHER-NAMES-1 is done: how a record by name is found in a file import (record-by-name.ts); that comes from OTHER-NAMES-1.
