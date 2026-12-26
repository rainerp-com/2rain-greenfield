Verdict: ACCEPT
35006ded902bc472ed971cc1b815eb6560e449a2

Read only: git show, diff and grep; no test and no database was run. The change of the permission check itself is sound. One control was left behind at 8ecacd809; 35006ded9 cures it.

## Cured in 35006ded9 (its parent is 8ecacd809; two lines in two files, no SQL, no snapshot)
test/evidence/ROLE-CHOICES-1.expected-red.json:148 now names 0311, where the text stands once (0311:250-251), and the record names both controls. By reading, the live-target test has nothing left to refuse from this function. Neither it nor the control was run here.

The finding as it stood at 8ecacd809:
B1. `role-choices-take-own-company` still changed the dead text. test/evidence/ROLE-CHOICES-1.expected-red.json:147-150 names `db/migrations/0301_role_choices.sql`, and its `original` is 0301:245-246, inside `stock_read_held`. db/migrations/0311_direct_delivery.sql:243 now replaces that function.
- By reading, test/architecture/expected-red-live-target.test.ts goes red ("every migration-targeted expected-red control mutates the live definition"): it lists each control whose function a later migration creates again, and expects none.
- The control itself would prove nothing: the database ends with 0311's text, so the company check stays and the test stays green.
- Cure: change line 148 to `db/migrations/0311_direct_delivery.sql`. The `original` stands there once, word for word (0311:250-251). The number of classified controls does not move.

## The questions
1. Same answer: yes. The only difference is `(SELECT ...)` round the mark (0311:253 against 0301:248).
   - A mark of NULL: `staff_record_mark` (0301:16-20) is a scalar function whose own SELECT may find no row; it then returns NULL. The new subquery has no FROM, so it always gives one row, holding that same NULL. The comparison is NULL or false as before, never true.
   - A need without permissionId: the guard `IS NOT NULL` still stands before the comparison. Without resourceId: the comparison is NULL. In both, OR and EXISTS treat NULL as not held.
   - The row stays a row of two values; the subquery is its first value.
   - `staff_record_mark` and `staff_record_tick` (0301:9-20) are IMMUTABLE, read no table and raise nothing, so the order or number of calls cannot show.
   - Still SECURITY INVOKER, STABLE, the same search_path. CREATE OR REPLACE keeps owner and privileges, so the REVOKE of 0301:254 holds; the snapshot's routinePrivileges still show EXECUTE for `postgres` only.
2. Once per call: yes. The subquery uses only the parameter `need`, no column of member, role or g, so PostgreSQL plans it as an InitPlan: worked out at most once per call, and only when first needed. The claimed seconds were not measured here.
3. Last text: 0311's. No migration from 0302 to 0322 creates, drops, alters or renames the function; only 0301:238 and 0311:243 define it. The callers (0301:273 and 0301:543) are untouched.
4. Snapshot: right. Its definition equals, character for character, the header form of pg_get_functiondef with 0311's body; nothing else in the snapshot moved. `role-choices-take-needs-its-tick` is aimed at the live text (once, 0311:257). All other controls on 0301 were compared by position: only B1's lies in the old function. All controls on 0311 still find their text exactly once.
5. packet/BATCH-273 (17b01ef27) and packet/BATCH-274 (6d8c1dd7b): neither restates it. Both still hold 0311 without this block, and the same control at line 147; they need this commit and B1's cure by merge, and the snapshot made again.
