# LEDGER-REPORTS-1 · S1 · Read the posted books

An accountant opens a trial balance on the company record and drills into the dated journal lines behind an account. Each currency ties independently.
Build in progress on `packet/LEDGER-REPORTS-1-s1`. The evidence below identifies its tested commits.
CI-9 [initial snapshot run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304190581) found the migration loader refusing a standalone PL/pgSQL block delimiter. The SQL now follows the migration runner’s block layout.

**Rule 17.** A released record query can offer a bounded table over another authorized source, with civil-date, unit and owner filters and a signed continuation. Fabrication job accounts, rental and repair accounts, and distributor accounts use the same read unchanged. S1 specializes the accounting arithmetic and keeps currency partitions separate.

**Design read applied**

- 6. The calendar owner resolves the company version at the start of the civil day, with tenant fallback. Its fiscal month determines YTD and prior earnings.
- 7. One read-only repeatable-read transaction holds the journal, related lock and source reads. The journal SQL itself uses one statement snapshot. The sealed ordering key includes the company entry counter, calendar, chart, scope, coverage, policy and release. A live grant and fence check precedes disclosure.
- 8. S1 reads all posted accounts by ID and class. The direction-based control-total reconciliation using `control_subledger_id` belongs to S4.
- 10. S1 extends main `f980c37c2` plus the reviewed note `88093fc0e`. It consumes the existing journal and includes no P-stack writer changes.
- 11. The SQL checks the company grant and active master, and protects source identifiers behind their own released read. A missing or foreign scope gives the same unavailable result.
- Posting coverage is unavailable. “Posted through” is deferred to S2. Books start, accounting close and inventory close have separate labels.
- Provisional migration 0087 and query reader 10. Before the first tenant, exercise the preceding reader against this specimen and both report queries (rule 21c).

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
5–6. This slice adds SQL readers and indexes. All existing writer routes continue through the posting kernel.
7. No existing refusal code, message or order changes.
8. Each mutation retains all bound SQL parameters.

