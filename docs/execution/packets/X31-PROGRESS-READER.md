# X31 PROGRESS-QTY s1b · company-scoped staging reader · migration 0088 · query rung 10

CI tier: pending full

- checklist: pass. Staging subtracts live consumption from stored cap. Issue repeats the bounds check. Parent archive checks every consumed line under lock.
- Test it yourself with `node --import tsx --test test/postgres/progress-quantity.test.ts`. After the release drops visits, revoking either visit read grant gives the same serialized refusal for live, never-allocated and fully reversed sources.
- Company scope. SQL checks the semantic-query boundary, the acting company's legal-entity read scope and all contributing type grants before reading either endpoint. Source and parent must belong to that company.
- Refusals. Missing, foreign and denied sources and unknown company UUIDs return the same serialized progress result. Other readers retain their typed scope errors.
- Allocation history. Before looking up a source, SQL checks header and line grants for every contributor that posted to this measure in the acting company, resolving link IDs in their posting releases. With those grants, a live unmatched binding withholds the row and a fully reversed allocation permits staging.
- Row consistency. Staging passes the source revision into the stable SQL read. A concurrent cap edit withholds the stale row. Missing caps, units, parents or grants also withhold it.
- Feature presence. The declared progress read model selects rung 10. Compilation, release admission and serving verify its measure and dependent reads.
- SavedDateTime. Parent archive uses the typed source-edit projection and readback. Staging uses the declared exact quantity and unit columns.
- Paths and SQL. Gateway and direct SQL share the grant and company checks. Apply, undo and the parent floor use the same allocation history. Every bound parameter is referenced, including in the company-predicate control.
- [Five refusal and reader suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46335236449) passed on `76737dffc`. [Migration replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46335773714) passed on `1da60c335` with the [CI-generated schema](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46335222298).
- All [15 mutation controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46335221984) reproduced the declared red and restored green on `76737dffc`. Restricting the historical grant lookup to the requested source fails the byte-identical refusal test. The cap-floor control targets its replacement in 0088.
