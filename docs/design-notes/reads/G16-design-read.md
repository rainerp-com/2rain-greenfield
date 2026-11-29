PROCEED WITH AMENDMENTS
G16-LINKED-READS design read (rule 24.3, Critical: company isolation). Read at tip 7294210b6 / code bd22c259, read-only, nothing run.

ISOLATION ANSWER: no path found where an s1 rule reads another company's row. Three independent guards hold: compiler admits only `sameEntity`;
runtime re-checks that the FK carries legal_entity_id on both sides (independent of the compiler); the read adds `legal_entity_id = source company`.
Company is immutable (immutableAfterCreate, FK ON UPDATE RESTRICT); updates parse `relations` as empty, so re-link is unreachable today.
Fail-closed holds: no grant / no row / archived / other company all leave pathValues unset -> MODULE_VALIDATION_OPERAND_UNREADABLE.

AMENDMENTS (before s1 leaves SKELETON)
A1 Grant is checked with `arguments: {}` (#authorizeValidationReads). current-policy.ts: a resource-mode permission with no company in its
   input allows ONLY tenant-wide grants. Safe, but wrong: a clerk whose Account-read grant is scoped to company A (the normal multi-company
   user) is refused UNREADABLE on every Job write in A, though she can open that Account directly (a direct get passes
   `<x>_get_legal_entity_scope`). The test actor holds global grants, so CI cannot see it. Fix: pass the source company as the get's scope
   parameter -- systemInput on create, the locked owner (inside the authorize(owner) step) on update. Never downgrade to membership-only.
   Test: scoped user with Job write in A+B and Account read in A only: A job decides on the limit, B job is UNREADABLE.
A2 The record says "the FK refuses first". On create it is the reverse: prepareMutation (rule + predicate) runs before insertRecord. So the
   predicate is the guard against a VALUE oracle: without it, A's user links B's account id, tries amounts, and sees REFUSED (over B's limit)
   vs MODULE_RELATION_VIOLATION (under it) -- binary search of B's credit limit without writing a row. The test's bare assert.rejects passes
   either way. Pin `code: MODULE_VALIDATION_OPERAND_UNREADABLE` on the crossed and archived cases; add the expected-red (drop the predicate).
A3 Existence oracle, predates G16 but G16 makes links to owned types common: requireRelationTarget reads by id with no company predicate.
   With no rule on the link (or a rule that does not reach the path operand): B's id -> MODULE_RELATION_VIOLATION (FK), unknown id ->
   MODULE_RELATION_TARGET_NOT_FOUND. Add the source company to that lookup on sameEntity links so both say NOT_FOUND. Own small packet is fine.
A4 Correct the note/record text (FK-first claim; grant paragraph) and record: on update the link is read from the STORED row; any future
   re-link operation must evaluate the candidate link, or a job moved from a 1000-limit account to a 100-limit one is checked against 1000.

NOTE'S QUESTIONS
Q1 Source record's company is the right reader scope (immutable, authorized, locked). Do not issue a separate read scope; but DO authorize
   the target get for that company (A1). Today's check is over-strict, not leaky.
Q2 FK + predicate is enough for isolation. Do not add a "same permission" compile refusal (permission ids are per type, so it would refuse
   everything); the per-company grant check in A1 is the real lever.
Q3 Confirmed. Gateway authorizes the create with {legalEntityId} before executor.execute (semantic-operation-gateway.ts ~1097-1106);
   requireActiveCreateLegalEntity locks the active company before prepareMutation. Only other execute caller is release verification.
Q4 Neither as an accident of order. Through the rule: always UNREADABLE (same as missing/archived -- no oracle; pin it, A2). On the plain link
   path: NOT_FOUND for both (A3). Optional: UNREADABLE currently carries the rule's own message ("over the credit limit"), which misleads
   when the account is merely archived; a neutral message for that code is worth one line.
Q5 s1. The catalog and the drafter already offer company-owned related fields at this tip, so the eval case is owed with the widening.

ARCHIVED / RE-LINK / COMPANY CHANGE
Archived target: never read; a job already linked to a since-archived account refuses every edit of a watched field (announced, not silent).
Accept, but say it in the note. Re-link and company change: structurally impossible today (see A4).

PLANNED SLICES -- conditions to write into the note now
s2 derived values: (a) unreadable operand refuses the write; never store 0/null (a line priced 0 is the silent harm). (b) the stored copy
   launders access: a Job field holding the Account's limit is visible to anyone with Job read; require the derived field's classification
   >= the source field's, and state that it is a snapshot (limit cut later is not re-derived).
s3 views: a list issued for companies {A,B} must join `target.legal_entity_id = row.legal_entity_id`, not `IN scope`, and check the target
   get per company in scope; a column the viewer may not read renders blank identically to an empty link. Decide archived-target display
   separately (a rule refusing is right; a list hiding history is not). Built-ins: admit only pinned `sameEntity`, never
   `crossEntityAllowed` between owned families; keep the runtime FK-column check as the independent gate.
s4 two hops: every owned hop is read in the ROOT record's company; refuse owned -> shared -> owned (company must not re-enter after a shared
   hop); each hop needs its own grant, archive predicate and lock; unreadable at hop 1 and hop 2 must be the same code.

NOT CHECKED: nothing executed; whether inspectValidation short-circuits (affects only how often A3 is reachable with a rule present);
built-in/pinned families; evidence run 46229970689 taken as stated.
