# LEDGER-REPORTS-1 · S1 · Read the posted books

An accountant opens a trial balance on the company record and drills into the dated journal lines behind an account. Each currency ties independently.
Build in progress on `packet/LEDGER-REPORTS-1-s1`. The evidence below identifies its tested commits.
CI evidence and earlier attempts are recorded below.

**Evidence**

- The [first snapshot](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304190581) failed at migration loading. Migration 0087 now uses the accepted SQL block layout.
- The [initial files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304695514) and [second snapshot](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305016492) failed on a missing runtime dependency. The canonical-model package now owns the response schema.
- At `8affff22d`, [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305713810) and [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305717875) are running. [CI-9 snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305721621) passed at this SHA. Its artifact supplied `db/schema.snapshot.json`; the fresh-tenant full-replay file was byte-identical.

**Rule 17.** A released record query can offer a bounded table over another authorized source, with civil-date, unit and owner filters and a signed continuation. Fabrication job accounts, rental and repair accounts, and distributor accounts use the same read unchanged. S1 specializes the accounting arithmetic and keeps currency partitions separate.

**Design read applied**

- 6. The calendar owner resolves the company version at the start of the civil day, with tenant fallback. Its fiscal month determines YTD and prior earnings.
- 7. One read-only repeatable-read transaction holds the journal, related lock and source reads. The journal SQL itself uses one statement snapshot. The sealed ordering key includes the company entry counter, calendar, chart, scope, coverage, policy and release. A live grant and fence check precedes disclosure.
- 8. S1 reads all posted accounts by ID and class. The direction-based control-total reconciliation using `control_subledger_id` belongs to S4.
- 10. S1 extends main `f980c37c2` plus the reviewed note `88093fc0e`. It consumes the existing journal and includes no P-stack writer changes.
- 11. The SQL checks the company grant and active master, and protects source identifiers behind their own released read. A missing or foreign scope gives the same unavailable result.
- Posting coverage is unavailable. “Posted through” is deferred to S2. Books start, accounting close and inventory close have separate labels.
- Provisional migration 0087 and query reader 10. Before the first tenant, exercise the preceding reader against this specimen and both report queries (rule 21c).

**Silent-harm controls**

The manifest covers seven mutations. `report-company-grant` removes the journal grant, `report-company-facts` mixes companies sharing account IDs, `report-civil-end` includes the next day, `report-side` swaps account debit and credit, `report-fiscal` forces January, `report-one-snapshot` admits the next statement snapshot and `report-withheld` replaces missing amounts with zero.

**Test it yourself**

1. Open a company with books started and a chart. Post a manual CAD journal dated October 15, debiting Cash 105.00 and crediting Revenue 105.00. Post another 7.00 on October 16. Use a year in the open period.
2. On that company’s record, open **Trial balance**, enter October 15 and run it. In a fresh book Cash has a 105.00 debit, Revenue has a 105.00 credit, and the CAD footer shows 105.00 / 105.00, difference 0.00, Balanced.
3. Open the Cash account name. The GL shows the 105.00 debit with its entry and line number. Change the dates to October 16 only. The Cash opening is 105.00, period debit 7.00, and closing balance 112.00.
4. A separate USD 9.00 debit and credit on October 15 produces its own 9.00 / 9.00 footer.

**Known bug classes — verification pending**

1. Company scope and source grants are checked on every page, with matching foreign and unknown responses.
2. The released read-model binding enables the feature. The registry supplies the query reader floor.
3. Accounting facts use stored civil days. A related saved date-time contributes its instant.
4. A missing required monetary operand withholds the table and its totals. An authorized open lock is distinct from an unreadable lock.
5. Migration 0087 adds SQL objects. Every existing expected-red target retains its definition.
6. Both new entry points read the journal. The posting kernel continues to own every write.
7. Existing refusal messages and order are unchanged. The grep for `query-budget-exceeded|Report deadline exceeded` under `test/` and `apps/web/test/` found no consumers.
8. Each mutation retains all bound SQL parameters.

