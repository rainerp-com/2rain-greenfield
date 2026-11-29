# X31 PROGRESS-QTY s1b · company-scoped staging reader · migration 0088 · query rung 10

CI tier: pending full

- checklist: pass. Staging subtracts live consumption from stored cap. Issue repeats the bounds check. Parent archive checks every consumed line under lock.
- Test it yourself with `node --import tsx --test test/postgres/progress-quantity.test.ts`. Issuing 4.25 of 6.25 offers 2. Issue those 2 and reopen the first ticket to see 4.25 available.
- Company scope. SQL checks the semantic-query boundary, the acting company's legal-entity read scope and all contributing type grants before reading either endpoint. Source and parent must belong to that company.
- Refusals. Missing, foreign and denied sources and unknown company UUIDs return the same serialized progress result. Other readers retain their typed scope errors.
- Live allocations. Each uncompensated original must match an authorized current measure and link in its posting release. A dropped or repointed link withholds the row, and fully compensated history permits staging.
- Row consistency. Staging passes the source revision into the stable SQL read. A concurrent cap edit withholds the stale row. Missing caps, units, parents or grants also withhold it.
- Feature presence. The declared progress read model selects rung 10. Compilation, release admission and serving verify its measure and dependent reads.
- SavedDateTime. Parent archive uses the typed source-edit projection and readback. Staging uses the declared exact quantity and unit columns.
- Paths and SQL. Gateway and direct SQL share the grant and company checks. Apply, undo and the parent floor use the same allocation history. Every bound parameter is referenced, including in the company-predicate control.
- [Five refusal and reader suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46318507140) passed on `084bc5bb3`. [Migration replay, tenant inventory and binder](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46319168472) passed on `413c5cba7` with the [CI-generated schema](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46318505688).
- All [14 mutation controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46318508026) reproduced the declared red and restored green on `084bc5bb3`, including the new runtime-grant, historical-link and unknown-company controls. The cap-floor control targets its replacement in 0088.
