Verdict: ACCEPT
50d2786efa7ad94e95279db3ce260107f308bf27

Code review of SCAN-1 slice 1, `git diff d11d42a25 50d2786ef`. Read only: nothing was run, so no test result here is my own. Newer commits up to 2db0ecd73 were looked at only to say what is cured there.

## Blocking
None.

## The eight new EXECUTE grants to `north_star_runtime` (db/migrations/0393_record_codes.sql)
All eight are SECURITY DEFINER with `search_path=pg_catalog,pg_temp`, taken from PUBLIC, and take tenant and environment from the trusted context, never from an argument. `platform.record_codes` has forced row security, no policy and no table grant: these functions are the only way in. "Right" is a live role grant of the named permission on the named type, in the named company (`file_import_reader`, 0377:74).

| Function | What the runtime can newly do | Own check |
|---|---|---|
| `record_code_add` (66) | write one live code on a record | edit right |
| `record_code_make` (88) | make a random code and write it | edit right |
| `record_code_remove` (109) | mark a code as taken off, once | edit right |
| `record_code_move` (120) | off one record and on another, in one transaction | edit right on both; two different companies refused |
| `record_code_standing` (143) | learn free, here or taken, and the last former record | edit right; own company and shared rows only |
| `record_code_did` (160) | read what a form key did | the person's own rows only |
| `record_codes_of` (172) | read the codes of one record, 201 at most | read right |
| `record_code_find` (183) | learn which record a code names | NONE beyond tenant and environment; the gateway reads each record as the person (record-codes.ts:133). Accepted in the design read |

No role, permission or table grant is added. The snapshot has exactly these eight runtime grants and nothing removed.

## What I tried to break and could not
- **RULE ZERO.** `recordCodeRefusal` asks only for a page and one edit right. The part is a source of the shared catalogue, the four acts are catalogue entries behind the company's own buttons, and the click test uses made-up types (kettles, shelves), renames the part and a button, and takes a button off. No type or page is named.
- **Company separation.** Add, standing and move compare a company's record with its own and shared rows, and a shared record with shared rows only. The former record is told only after it was read as the person. The company in the address gives nothing: every record is read with it, as the person.
- **Rights.** Each write asks the record's read, the type's edit, and the edit again in the database. A move asks both for both records. A forged press by somebody without the edit is 403.
- **Two at once.** One lock for each code covers own against shared, which the unique index alone does not. A move and a take-off at the same moment meet on the row; the loser gets "gone" and the move's transaction undoes itself.
- **Replay, lost answer.** `already()` runs before the act, after a refusal and after a fault. `make` has a lock for each form. The unique keys on form and person stop a second row.
- **Upgrade.** Normalising, the surface payload and the reader floor (277) change only when `recordCodes` is there. No first-party release digest changed.
- **Tests.** None deleted, skipped or weakened. The saved pages differ only in the stylesheet's name; the shard list only gained 840. The warehouse scan test kept its checks and gained two cases.

## Filed

**1. A code on an archived or merged record can never be taken off or moved there. Cure before slice 2 is joined.**
- Where: every act names its record without archived ones (record-code-actions.ts, `called`), and an archived record shows no buttons (surface-runtime.ts:3515, 12372). `find` and `taken` do count it.
- Case: "Filter A" and "Filter A old" are the same part; the maker's bars 5901234123457 are on the old one. It is merged into Filter A. A scan opens the merged record. Adding the bars to Filter A is refused: "already in use here, on another record. Take it off there first", with a link to a page that has no button. Restoring first is the way round, but not after a merge that moved stock (`MODULE_MERGE_STOCK_MOVED`, module-runtime-interpreter.ts:19123). Then those bars are stuck for good. A scrapped, archived machine has the same trouble until it is restored.
- The charter says merging moves the codes and an archived record keeps them "until they are taken off". The record says a code stays; it does not say it is stuck.
- Not blocking: nothing is lost, wrong in stock or money, or shown to the wrong person. Not cured at 2db0ecd73; no test there archives or merges a record with a code.
- Cure: let take off and move work FROM an archived record (never TO one) and show those two buttons there; or move the codes with the merge.

**2. Rights checks with no test of their own.** The database's refusals in `record_code_make`, `record_code_remove`, `record_code_standing` and `record_codes_of` have neither a test nor a control; only add and move do. The code is there and right. As these are permissions, add one refused call for each beside the existing "The database asks for itself". Not at 2db0ecd73.

**3. The same bars on an own record and a shared one: only the lock prevents it, and no test runs that race.** Add one with two connections.

**4. The database does not check that the record is of the company named, or that a type owned by companies has one.** A direct call with company A and a record ID of company B, or with no company, would be written. The gateway reads the record first, so no person can reach this. A comment says so; keep every later slice behind the gateway.

**5. A move from a shared record can only go to a shared record.** Its page names no company (surface-runtime.ts:2402), so no kettle is offered. kt-100 moved by mistake from Red kettle to Top shelf cannot be moved back, though `moveCode` names itself as its undo. Way round: take off, add again. Say so on the form, or ask for the company.

**6. A failed read counts as "no match".** named-records.ts:151 and 190 catch everything, also a lost connection. If shelf BRG-1 has the code and the read of items fails, the scan opens the shelf instead of asking, and `numberOf` lets a code through. Pass over refusals only.

**7. Cost not measured.** Every search now asks every type with a page, four at a time, where it asked a short list before. Time it on a full design.

**8. A move does not ask `numberOf` for the new record.** A code equal to Red kettle's own number may move to Blue kettle; a scan then asks which. Harmless, but the add refuses the same thing.

**9. Small.**
- A single sign that unfolds to three (such as U+3231) passes the length check and fails on `code_text`: a fault instead of "too short".
- `standing` and `codesOf` throw `RecordCodeRefusal` outside `running`, for a person who may read only names of a type but edit it: an error page instead of a sentence.
- `numberOf` compares the text as typed, so "BRG 6204" is not seen as the number BRG6204; the scan then asks.
- Leaving out invisible signs is claimed and has no test.
- A type whose edits ask two rights still reads "nobody can edit its records" (canonical-model record-codes.ts:79).
- On an arranged page the codes, with Take off and Move, are absent until the company places the part; the approver is not told.

## Faults of slice 1 already cured later
- 84f976c7a: a button on codes asked the edit right of every coded type; now only of its own. It was cost, not a wider right.
- 73ef56a11: `record_codes` was missing from the tenant-completeness manifest, and refusals raised by the database had no sentence. The architecture check would be red at 50d2786ef.
- b1c9ed21a and others up to 2db0ecd73: the block and its table were missing from the general-blocks list, the press-undo list and the language decision.
- 7c4b48b4a: choices of a scan said "Kettles detail: ..."; the word is gone.
- 466a2007e and 4357dc4fd: the control `scan-form-of-another` and its test were put right.

## Not read
- Slice 2 itself: only what bears on slice 1.
- `part-pairs.json`, the AI eval cases and the company-rule pins beyond their diff.
- The base's RECORD-PARTS-1 and BUTTON-ACTS-1 code beyond the paths these acts use; the merge engine beyond the restore refusal.
- Built-in types without a search by name or number: whether any exists that can have codes. For such a type the acts call every record "a record with no title", and a move could pick the wrong type and be refused.
- Any test, control or CI run: not run, results not seen.
