VERDICT: MERGE  (no blocking production defect found; 4 small production notes N1-N4 that can ride S2, and 8 control
gaps G1-G8 that should be closed before S3 emits any set operation. No design-level problem.)

Read-only critical read of origin/packet/LINK-SET-LATER-S1 tip efa2a5590 against origin/main 37f50ee37 (main is the
merge base, so the tree diff is the packet diff: 30 files). Read from git archive in /tmp/claude-1000/mythos-work/lsl-s1.
NOTHING WAS EXECUTED: no pnpm, no tests, no database, no checkout, no edit. Every finding is by reading. CI was not
looked at. A second-opinion pass I tried to run timed out, so this is one reader's read.
I = packages/postgres-provider/src/module-runtime-interpreter.ts. G = packages/runtime/src/semantic-operation-gateway.ts.
Line numbers are the branch tip.

------------------------------------------------------------------------
WHAT I CHECKED, IN YOUR ORDER
------------------------------------------------------------------------
1. A set without a person's yes, through any door: none found.
   - The gateway checks the grant for every channel before anything else runs (G:1528, assertConfirmationGrant
     G:856-894). The grant is bound to principal, release, record, revision and the full input digest (G:877-889),
     so a grant for target A cannot carry target B or a clear.
   - A catalog that lowers the confirmation or widens the input is refused whole (G:2793-2828); the compiler refuses
     it by name first (packages/compiler/src/conformance.ts:2525-2534).
   - The assistant: classed "needs your OK" ahead of the tier and confirmation checks
     (packages/operations-agent/src/risk.ts:69-73). It also cannot form the input: it builds recordId,
     expectedRevision, values, relations, patch, arguments only (packages/operations-agent/src/session.ts:2325-2345),
     and a set without `target` is refused at the gateway (G:1986-1994) and again in the writer (I:12948-12953).
   - Workflow, import, API: no grant mint on those channels; a call without a grant is refused (tested, all five
     channels, test/postgres/link-set-later.test.ts:498-514).
   - Generic web confirmation page (apps/web/src/surface-runtime.ts:3085-3100): mints only for an operation a
     surface action is bound to; S1 binds none.
   - Linked steps: untouched. A linked-step grant is review-only and bound to the record's revision; a set bumps
     the revision, so a set between review and confirm is a stale refusal.
   - Replay: the idempotency digest includes the pinned company (G:1654-1658); a replay returns the first receipt.
2. Signed, posted, approved, or under an approval rule: refuses.
   - Change approval read at run time from every ACTIVE update operation of the type (I:6476-6498).
   - Update preconditions read at run time, plus the set operation's own (I:6499-6505). B1 holds: a lifecycle added
     after the set operation binds, because nothing is copied at emission.
   - No active update operation: refused (I:6485).
   - A decided move approval pins the revision; a set bumps it, so it fails closed.
3. Target in another company, unreadable, or archived (B4, all link kinds): refuses, one code, subject and message.
   - Read grant decided before any row lookup (I:2608-2633, I:2725-2802), then the lookup in the record's stored
     company (I:6529-6548), then archived refused for every link kind (I:6551-6552).
   - I checked the one place a company check could be skipped: a link whose foreign key does not carry the company.
     For tenant types that only happens when the target is a shared type (conformance.ts:1068-1092), which has no
     company to cross. Built-in types are out of scope by the note (A9).
4. Stale revision: checked under the row lock (I:6465-6469) and again in the UPDATE's WHERE (I:6616).
5. History row: one row, old and new target, INTERNAL, keyed auditFieldId(relationId) (I:6574-6581).
6. Pinned company (A3): the gateway passes the entry's company for a set (G:1648-1653); the owner row is locked
   in pinned mode (I:2585-2599, I:4268-4273); the lock, the prior read and the UPDATE all carry the stored owner.

------------------------------------------------------------------------
PRODUCTION NOTES (none blocks the merge; fix in S2 or as a follow-up)
------------------------------------------------------------------------
N1. A set to the value the link already has still writes. I:6506-6517 reads the prior link "for the audit row and
    the 'nothing changed' case", but there is no such case: no comparison follows.
    Scenario: a Site's Billing account is Acme. A person picks Acme again and confirms. The revision goes up by
    one and a history row "Acme to Acme" is written. The revision bump is what kills an open customer decide link
    and makes a drafted invoice need re-drafting (note §3.5), so the customer's link stops working although nothing
    changed. Either refuse or return without writing when target equals the stored value, or delete the comment
    and state in the packet record that it is accepted.

N2. Two catch-alls turn any error into a business sentence.
    - I:6546-6548: every error from the target lookup becomes "That record isn't available for this link." That
      is right for not-found and archived. It is wrong for a deadlock, a lock timeout or a dropped connection:
      the person is told the customer is unavailable when a retry would work, and the real cause is not logged
      by name (ADR-0046).
    - I:2798-2800: any error in the read-grant decision becomes "not readable", so a policy-store fault reads as
      the same sentence. Failing closed is right; hiding the cause is not.
    Narrow both to the two expected codes (MODULE_RELATION_TARGET_NOT_FOUND, MODULE_RELATION_VIOLATION) and let
    the rest propagate.

N3. The pin is honoured when present, not required. G:1648-1653 passes invocation.recordCompanyId only if the
    entry named one. With none, the owner read falls back to the update rule: the one live row with that id
    (I:4274-4293). The actor is still authorised for the stored owner and the UPDATE still carries it, so no
    company boundary is crossed. But packet claim 6 and the gateway comment ("never 'whichever row has the id'")
    say more than the code does. The assistant door, for one, issues a set invocation with no company
    (session.ts:2416-2423). Either refuse a set whose entry names no company on a company-owned type, or say
    "pinned when the entry names a company" in the record.

N4. The read-grant check takes the first active get query of the target type (I:2746-2751, Array.find). If a
    type ever has two active get queries with different permissions, catalog order decides which one counts as
    "may read". Customize emits one get per type, so tenant types are fine today. Make it deterministic (the
    relation's own picker query, or all of them) before built-in types are covered.

------------------------------------------------------------------------
CONTROL AND TEST GAPS (close before S3)
------------------------------------------------------------------------
Would the listed controls turn red? I read all 20 entries in test/evidence/LINK-SET-LATER-S1.expected-red.json.
Each mutation removes the guard it names and the named test would fail on it; none drops a bound SQL parameter
by accident. Two worth naming because they looked suspicious and are fine:
  - lsl-c17-predicate passes an empty array to editCompanyClause and blanks the clause. The parameter is dropped
    together with its placeholder, so the SQL stays valid; the UPDATE then hits both rows and requireMutation
    fails. Red for the right reason.
  - lsl-c8-approval: in the fixture an Approved Site is refused by BOTH the approval rule and the update's
    "only while Draft" precondition. The control still goes red because the test asserts the approval code, and
    the gate runs first.

G1. B2 (ii) is a file list, not the control confirm2 asked for. test/unit/link-set-later.test.ts:178-214 greps
    for files containing "issueOrdinaryGrant(" / "issueConfirmationGrant(". It goes red when a new FILE mints. It
    stays green when a listed file adds a second mint path (surface-runtime.ts already has three), or when the
    method is called through an alias or bind. It is also not in the expected-red list. Confirm2 B2 (ii) asked
    to "assert none is reached for a set on a tenant's live record without a person's submit"; that assertion
    does not exist. At minimum count call sites per file; better, a test per door before S3.

G2. C8 has no scene where the approval rule is the only barrier. Give the fixture a state where edits are
    otherwise allowed and approval is required (update allowed in Draft and Approved, approval whileIn Approved),
    so green proves the gate and not the precondition.

G3. The set operation's OWN precondition (the business's "only while Draft", I:6502) has no test and no control.
    The fixture's set operations have an empty precondition. Deleting I:6502 leaves everything green.

G4. "No active update operation: refused" (I:6485, B1's second half) has no test and no control.

G5. The run-time refusals for a required link (I:6471-6472, packet claim 3 "refused again at run time") and for
    an archived record (I:6463-6464) have no test. The compile refusal for required is covered (lsl-c5-required).

G6. The company leg of the read grant is untested. lsl-c11-read-grant revokes the Account grant outright. A
    person who may read Accounts, but not in the record's company, is the case I:2763-2776 exists for; removing
    that block leaves everything green.

G7. C17 runs as a manager who may act in both companies. The note's C17 is "actor for company 1 only". The row
    isolation is proven; the authorisation half (naming company 2 without rights there) rests on older tests.
    There is also no scene for a set whose entry names no company (N3).

G8. Compile checks without a control: a set on a line table, a retired link, a link of another type, tier o1
    (conformance.ts:2538-2562). Only `required` is mutated. Also the catalog's "exactly three inputs" refusal is
    tested (unit :101-111) but is not in the expected-red list.

Not gaps, by the note: C7 (replay) has a test and no mutation because the code is the trust service's; C9, C10,
C13-C15, C19, C20, C22, C23 belong to S2-S4. Your brief lists C19 under B2; C19 is the open-link count sentence
and is S2 by the note, and the packet record says so.

------------------------------------------------------------------------
WORDING AND RECORD
------------------------------------------------------------------------
W1. Packet record still has three placeholders: CI_URL_PLACEHOLDER (line 4), CONTROLS_URL_PLACEHOLDER (line 54),
    UNIT_SUITE_PLACEHOLDER (line 60), while Status says BUILT.
W2. Packet record says 20 controls and lists 6 unit plus 14 PostgreSQL; that matches the file. Good.
W3. Two refusals a person will meet are still engine text, not the note's §3.5 sentences: a stale revision gives
    "module record revision does not match expectedRevision" (I:6465-6469; note: "Someone changed this Site while
    you were editing. Reload and try again."), and a wrong pin or missing record gives "module record was not
    found". S4 can map them; say so in the record, since the record claims the sentences.
W4. "This record's links can't be changed: it has no edit action." (I:6374-6377) is not in §3.5 and "edit action"
    is not an owner's word. Suggest: "This record can't be edited, so its links can't be changed either."
W5. Comment at I:6506 promises a "nothing changed" case that is not there (N1).
W6. Gateway comment G:1646-1647 overstates the pin (N3).

------------------------------------------------------------------------
NOT VERIFIED
------------------------------------------------------------------------
- Nothing was run; "would turn red" is by reading the mutation against the test.
- Import and workflow entry code was not read; I relied on the gateway refusing every channel without a grant.
- The release verifier's reach (it returns "readable" for every target, I:2734) was taken from the packet
  record's reading, not re-read.
- CI workflow, run-matrix and the architecture test list changes were skimmed, not checked line by line.
- The ADR-0052 §4 amendment text was not re-read against the code.
