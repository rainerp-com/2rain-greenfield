# CHANGE-FILL-2 reviews one answer and edits older records

Status: CODE FINAL (checks pending)
CI tier: pull request

When a shop adds a required text field due on edit, someone who may read the whole list and update its records can review one common answer. The closed provider names the readers it found and counts eligible, previously answered, archived and locked records. It offers no edit when an unknown use of the type, operation or field could affect other work.

## Consent and scope

- Only an active person in the selected company may review, start or continue. An AI, a program and a scheduled action cannot stand in for that person. Both a human request and the database membership check are necessary. The existing bulk check asks for zero rows.
- The server holds the review. At confirmation it recounts the same question under live rights and the pinned release. It compares the original identities, revisions, answer and counts. Copying a result gives no authority. Repeating a start returns the same handle.
- The next edit checks the current rights, exposed fields, release fence and policy under a transaction. It locks only the selected company’s row. If its revision changed, it was archived or it has an answer, the run leaves it alone. A later arrival never fills an approved slot.
- A server-issued child request pins the company for exactly the reviewed operation and record. The gateway keeps the company in the ordinary receipt’s input digest, and the ordinary writer verifies the owner, rights, edit conditions, revision and saved answer. The child has no additional permissions. An ordinary edit without a pin still refuses an ambiguous ID.

## Limits and evidence

- The work is local to a demonstration service. There is no sign-in change, customer route, queue, new database privilege, worker or unattended continuation. Permissions lost after review require a fresh review. A process restart loses the approval and progress here. Ordinary receipts and history remain.
- In PostgreSQL `older-fill`, a second company uses an identical record ID. The proof exercises 100 reviewed old records with two new answers and one stage change after confirmation. It asks for exactly 97 ordinary histories and three skipped edits, and checks both companies separately.
- The independent reads accepted the original closed proof at `9be9ebdbfe` and the active-person checks at `504602cb52`. In 53132089379 the live release stored stages as ordinary choice fields. The review had only recognized the earlier representation. At `b6d3f14847` it reads the active machine from the verified design and requires the stage to be visible.
- In 53133489684 the owner lookup correctly refused an ambiguous ID after the gateway dropped the selected company. At `c39254c4ca` a child edit carries its qualified owner all the way through. At `54e31146f1` the billed row lock control uses the new argument in both the original query and its deliberate break. All 10,437 registered breaks still name live text.
- In 53134296458 the edits passed, but the history assertion counted the raw field ID. The history stores the audit ID. At `0b4f9b4709` the test requires the exact record type and audit field for all 97 entries.
- The two cases in test/postgres/older-fill.test.ts passed together at `c19ef41c86` in run 53134915223. This includes the edit and history assertions above. It is a downstream test of this change. The native branch has no separate green build at this revision.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CHANGE-FILL-2", "base": "a935aacafc620a0836acb43412d0af32f5722544", "head": "0b4f9b4709115e5a6e1438ce46e04793f9c059b4",
 "changedPaths": [
  "packages/postgres-provider/src/bulk-jobs.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/older-fill-readers.ts",
  "packages/postgres-provider/src/older-fill-run.ts", "packages/postgres-provider/src/older-fill.ts", "packages/postgres-provider/src/record-writer-transaction.ts",
  "packages/runtime/src/request-runtime-view.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/evidence/BILLED-CHARGE-1.expected-red.json",
  "test/evidence/CHANGE-FILL-2.expected-red.json", "test/postgres/older-fill.test.ts"
 ],
 "symbols": [
  {"path": "packages/postgres-provider/src/older-fill-run.ts", "name": "OlderFillRuns"},
  {"path": "packages/postgres-provider/src/older-fill-readers.ts", "name": "readersOfOlderFill"},
  {"path": "packages/postgres-provider/src/older-fill.ts", "name": "requireFillPerson"},
  {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "stillMissingText"},
  {"path": "packages/runtime/src/request-runtime-view.ts", "name": "issueRecordWriterChildView"}
 ]
}
```
