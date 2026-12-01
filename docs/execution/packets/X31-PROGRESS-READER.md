# X31 PROGRESS-QTY s1b · company-scoped staging reader · migration 0115 · query rung 17

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46600599403/attempts/2
PR: #173 https://github.com/rainerp-com/2rain-greenfield/pull/173

- checklist: pass. Staging subtracts live consumption from stored cap. Issue repeats the bounds check. Parent archive checks every consumed line under lock.
- Test it yourself with `node --import tsx --test test/postgres/progress-quantity.test.ts`. With either retired visit grant missing, an untouched source gets the same serialized refusal in a company with no visits and one with a fully reversed visit on another source.
- Company scope. SQL checks the semantic-query boundary, the acting company's legal-entity read scope and all contributing type grants before reading either endpoint. Source and parent must belong to that company.
- Refusals. Missing, foreign and denied sources and unknown company UUIDs return the same serialized progress result. Other readers retain their typed scope errors.
- Historical grants. Committed activation swap receipts select this tenant and environment’s release declarations. SQL checks each declared contributor type and read permission ID for the measure, including earlier permissions on a retained type. After authorization, a live unmatched binding withholds the row and a fully reversed allocation permits staging.
- Row consistency. Staging passes the source revision into the stable SQL read. A concurrent cap edit withholds the stale row. Missing caps, units, parents or grants also withhold it.
- Feature presence. The declared progress read model selects rung 16. Compilation, release admission and serving verify its measure and dependent reads.
- SavedDateTime. Parent archive uses the typed source-edit projection and readback. Staging uses the declared exact quantity and unit columns.
- Paths and SQL. Gateway and direct SQL share the grant and company checks. Apply, undo and the parent floor use the same allocation history. Every bound parameter is referenced, including in the company-predicate control.
- All [five reader and refusal suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46337706378) passed on `3fd7e3485`, including 21 progress tests. [CI regenerated the schema](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46337705971). [Migration replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46338243337) passed on `19ae8afa1`.
- All [16 mutation controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46337706236) reproduced their expected failures and passed after restoration on `3fd7e3485`. Requiring a posting in the company and skipping old permissions on retained types each failed its regression test. The cap-floor control targets its replacement in migration 0113.
