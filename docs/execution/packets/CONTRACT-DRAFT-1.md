# CONTRACT-DRAFT-1 — a document the customer signs, drafted with the record type it belongs to

Status: PARTIAL (first slice: the drafter; gates still to run)
CI tier: pending

## First question of the design: does ONE change set compile? YES
A record type, its customer link and stages, a contract template, a signature slot, its sign link and the `signed` guard compile in one change set (`test/unit/contract-draft.test.ts`, first test, through the real sandbox compile). Option A of RENTAL-JOURNEY-1 stands.
Found on the way: the release model refuses a date-time field in a sign link's disclosed fields (`CANON_DATE_TIME_CONSUMER_UNSUPPORTED`), so an agreed start and end cannot be printed yet on a document the customer signs. Being worked on.
