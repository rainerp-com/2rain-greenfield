# X20-RESOURCE-BLOCKED

- Status — ready for lead review and integration. Snapshot tip `d62656945`. Production commit `e92e9d65046f0e1f4b4b1d61a151ad05f6a2211f`. Migration 0090, operation reader 22, query reader 11.
- General block — a required own-row choice controls whether any bookable record can accept new demand. Dispatch, semantic commands and availability use it unchanged for rental equipment, hotel rooms and field-service crews.
- Existing commitments survive every status edit. A NULL or unresolvable status blocks new occupancy on that record and excludes only that member from class witnesses.
- What stays narrow — status has no dates. Use the class-member outage command for dated leave. Standalone dated outages and linked or computed operands need separate work. Customize authoring is the next slice.
- Review focus — one post-lock member snapshot for both solves, named endpoint lock order, marginal confirm deficiency, atomic kit/import refusal, scoped reads and the pre-swap operation reader.
- Test it yourself — `node --import tsx --test --test-name-pattern='a hold waiting on a status write|a class holds one status snapshot' test/postgres/booking-class-reservation.test.ts` exercises both lock races in disposable databases.
- Coverage grep — `rg -l 'booking\\?\.(resourceBlocked|invalidResourceBlock|operationReaderRequired|classCapacityTaken|classSearchLimit|tryAgain)\b' test apps/web/test` matched booking-class-reservation.test.ts and booking-commitments.test.ts.
- PostgreSQL — [serving and preceding reader](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284434592/job/141413788874), [availability](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284434592/job/141413788893) and [activation](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284434592/job/141413788983) passed. Two activation-fixture failures were corrected at `44dce9ccd`. Both writer files passed in the [rerun](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284865888).
- Passed — [compiler and integration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284454881), [architecture](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284459459).
- Controls passed — [8 X20](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284481290), [6 G19 controls moved to live bodies](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284486993). [CI regenerated both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46284439127). Full replay matched byte for byte.
- Before first tenant — confirm final reader numbers against the actual preceding serving binary, repeat the locking and isolation read, and exercise upgrade and rollback with open claims.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46384075941
