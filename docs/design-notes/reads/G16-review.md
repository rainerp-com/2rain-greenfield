MERGE
G16-LINKED-READS silent-harm review (rule 24.2, Critical: company isolation). Tip 7a7fe3240 / code a1d85f5f3 vs origin/main f3519b3e.
Read-only via git show; nothing run. Evidence 46232772752 (files) and 46232775253 (controls): success; dispatched from main, the job log
shows the checkout of a1d85f5f3 (the code SHA; the tip adds only the record).

ISOLATION: no path found where a rule reads, or a link check reveals, another company's row.
- Create: the rule read adds `legal_entity_id = systemInput company` (the company the gateway authorized and requireActiveCreateLegalEntity
  locks). A's clerk links B's account id: no row -> pathValues unset -> UNREADABLE whether the amount is under or over B's limit, so no
  binary search of B's limit. The grant is checked in that same company.
- Update (focus 1): owner = readRecordCompany(parsedInput.recordId) FOR NO KEY UPDATE, then authorize(owner), then the deferred fill with
  that same `owner`, all in authorizeBeforeReplay inside the write's own transaction (postgres-trust-service.ts:192, before mutate).
  loadFormulaPaths re-reads the company of the same locked row; the column is immutable. The set is keyed by query id, not company, but
  it starts empty, only this step fills it, and the later policy-version check can only clear it. No way found for it to hold a grant
  decided in another company. Non-company source with a scoped target: owner null -> skipped -> UNREADABLE.
- Re-link stays unreachable: parseMutationInput gives update/archive/restore empty relations; field-origin links (pinned inventory
  references) are not in revision.relations, so no rule path runs over them.
- Fail-open: none. Every new `continue` (FK lacks the company column, no source company, no grant, no row, archived, policy read threw)
  leaves pathValues[relation] undefined = UNREADABLE (formula-validation.ts:137-141). `null` ("absent") still means a truly empty link.

A3 / requireRelationTarget (focus 2): three callers, one file; no second copy of the check in packages/.
- insertRecord (creates, template lines; workflows and capability executors arrive here): passes the company only when systemInput is
  the entity's own company column; the predicate is added only if the target is company-owned AND the FK lists the company on both sides.
- Tenant-shared target: no scope -> unchanged. Cross-company-allowed link: FK does not carry the company -> unchanged.
- Parent guards and restore pass none: they re-check a STORED link the composite FK already forced into one company; nothing is skipped.
- Nothing that used to succeed now refuses: any row the predicate rejects was already refused by the FK at insert.

ORACLE: closed on the plain link and on the rule path. B's id and an unknown id give the same code and literal message (NOT_FOUND
"relation target was not found", or the rule's UNREADABLE). B's archived row also says NOT_FOUND, not VIOLATION. Timing: one primary-key
statement either way; B's row is filtered before the row lock, so A neither waits on B's writers nor locks B's row any more.

A1-A4: all applied (A1 in the source company, never membership-only; A2 pins under/over/archived; A3 + control; A4 text in record/note).

NOT BLOCKING (owed; add to the record)
N1 Residual oracle outside this diff, by reading only (not traced through the gateway): lockTotalledParents runs BEFORE the rule and the
   link check, unscoped. A's user creates a line whose header id is B's: B's header is locked FOR NO KEY UPDATE for A's transaction (A
   stalls B's writers; A waits while B writes = timing signal), and a B header at its line maximum answers MODULE_LINE_MAXIMUM_EXCEEDED
   instead of NOT_FOUND. Predates G16; "no existence oracle" holds for plain links, not totalled line parents. Small packet: same predicate.
N2 Not isolation: the deferred update-path grant check now runs inside the write transaction but outside withRecordCompanyPolicyClient.
   On web POSTs it joins the request's read snapshot (no extra connection; grants as of the snapshot, guarded by the policy-version
   checks). Where no snapshot is held (workflow runs, callers without readSnapshot) each decision takes a second connection from the
   runtime pool (max 6, no timeout) while the first holds row locks; before G16 it ran before the transaction. Six such updates at once
   could wedge the pool (loud, no wrong data). Cheap fix: decide on the locked client, as authorize(owner) does. By reading, not run.
NOT CHECKED: gateway create authorization and the release-verification caller (taken from the design read, Q3); template-line creates
whose line rule shares a query id with the header rule (line company assumed = header company).
