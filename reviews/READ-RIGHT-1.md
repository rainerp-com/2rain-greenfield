Verdict: ACCEPT
a7ec7c18e20db23070acab1556a834eefccc2704

READ-RIGHT-1, round 3 (rounds 1 and 2: READ-RIGHT-1.r1.md, READ-RIGHT-1.r2.md). Own commits 9ddbbba3e, 8446e249d and
a7ec7c18e, and the merges c1c77e456 and d8a1e5bca of packet/BATCH-260. No blocking defect.

## The questions
1. The defect of round 2 is repaired.
   - My own seven changes, stored with the roots of 6164924a7: this code gives all seven roots back, also when only
     five or six are live. Adding the read on the stored fifth compiles to its recorded root.
   - The packet's own fixture is honest: the code of 84079231a (before the packet) makes the same seven changes and
     the same seven roots.
   - The compiler accepts everything it accepted: 192 cases (three approvals: line edits, an action, an action with a
     linked step; each combination of six rights of the named role), old code against new code. None goes from
     accepted to refused. Four go the other way: the read without the bookings right, as intended.
   - A new wrong naming is refused where it is saved. The form, the assistant, the raw draft and the signed-in Builder
     all end in `#draft` of customization-service.ts, the only place that writes a recorded change; the check stands
     there, and once more in the form's preview.
   - Not held to the read: rolling back to a release with such a naming, a platform upgrade that replays it, and a
     draft saved before the install (the record says the last). Right by the ruling: they bring back what is recorded.
     Sight and approval stay refused at the moment of use, so nobody approves more. There is no other import: a
     starter has to go through a draft, and is then held to it.
2. Against the live design (run on the packet's fixture):
   - Name the role and give it the read in one change, in either order: accepted.
   - Take the read from a role that a live action names: refused, with the sentence that names role, record type and
     right. "Add it to the role first" reads a little odd there; the other half, "or name another role", helps.
   - Live and wrong already: approval off, the read added, any other change: accepted. A second wrong role: refused.
     The same role on a further action: refused, because that naming is new.
   - Taking the bookings right as well from the wrong role is refused by the compiler, as before the packet.
3. A recorded approver who may not read:
   - the approver sees no values and no Approve, reads why, who can change it, and that the request waits; can decline;
   - the owner reads role, type and right to add on "Approval of a move", if they may read the type; Record approvals
     shows the owner nothing special, because a person holds the role;
   - the waiting person still reads "Waiting for <name> to approve", a person who cannot. Older than this round and
     not wrong about who must act, but the record no longer says it. Note 1.
4. The upkeep text is right now: the NEW commit, only `shipped`, `releaseRoot` and `chain` lines. The test asks the
   real registration and the real loader over a pool in memory, and one test proves that this path refuses another
   stored read for cost objects, fills and rules. The line in the kernel map is true, names the pattern and the test,
   and is one row.
5. The merges lost nothing: every file the packet changed has the same own change before and after; only ci.yml and
   package.json differ in the first. PART-FOR-JOB-1 and TOTALS-SHOWN-1 bring no new pick of a query; the one new "get"
   (totals of a list) names its query by ID. Both new controls are genuine by reading. All 5800 originals of all
   manifests stand exactly once.

## Notes, not blocking
1. Record: say again that the page names a person as the one who is waited for although they may not read.
2. The two lines on `read-right-named-approver` still say "accepted at compile"; it is now the check of the saved
   change. The compiler accepts that role on purpose.
3. The record still holds the placeholder "@@CTRL@@", and its "Gates" were run on an older merge. Fill both from the
   last runs, with `recorded-approver` and the 8 controls.
4. The unit test pins which FILES call `newNamedApproverProblem`. A second way to save a change, which does not go
   through `#draft`, would not be seen by it. There is none today.

## Join notes the record lacks
- FREIGHT-COST-1: my note of round 2 is already answered on its branch: stock_cost_reads (now in 0261) asks the query
  the type's create reads back. The SQL rule stands twice then; name it in the record's list of SQL places.
- STEPS-1 does not touch move-approvals.ts. `approverReads` and `earlierReads` both go through every linked move of an
  action, so a named approver of a list must read each linked type. The list is new in that packet, so this is free.
- BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1: any new refusal of theirs in a compile check falls under the general rule too.

## Not verified
- No PostgreSQL, browser or control was run. `recorded-approver` (service and platform upgrade) was read, not played.
- Run here without a database: record-read-query.test.ts 12 of 12, stored-release-reads.test.ts 9 of 9.
- The sentence for a waiting person and the owner's page were read in the code.
