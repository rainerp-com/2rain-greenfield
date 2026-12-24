# COMPANY-RULES-1, slice 2 — design paragraph

Status: 2026-12-24, before building. It adds to `COMPANY-RULES-1-design.md` (binding), and changes nothing in it.

**The owner's example when “Needs service” cannot be booked.** No migration is needed. Today a linked move into a stage that stops bookings makes the pressed record *have* the other one (`stepDoes`: `keeps`), and nobody can move it out while it is had. For a rule that would be wrong twice. The hire would keep the loader after it came back, and “Service done” would be refused for ever. The database would also not know of it, because its functions (0264, 0266, 0269) read the action's own steps. So a rule's move **never takes hold**: it puts the loader in the stage, and it lets go of the loader if the hire had it. Everything that asks which record has which one (`holdLinks`, `finishedLinks`, `passedLinks`, `stagePutBy`, the way back in `record-finish.ts`) counts the action's own steps only, exactly as the SQL does; a rule may answer no, so nothing may rely on its step. Page and database then agree without a change in SQL. The refusal of slice 1 goes for such a stage. It stays for a step marked “still has it”, and for an action that opens another record.

**One list per press.** When the rules have answered, the action's definition is cut down to its own steps and the steps answered yes. The review, the rehearsal, the locks, the writer and the notes all work on that list; none of them has to know what a “no” is. The token holds every listed step: one answered no as `notProposed` and its ID only.

**Before anything else.** The closed list is asked again when a release is admitted (`verifyCompiledRelease`). A release with a rule carries reader number 208 instead of 194, so a server that cannot ask a rule refuses it.

**Asking.** `prepareMoveReview` reads the rule's fields and the revision in one short read, gives the connection back, and runs the guest in places of its own: 1 per customer, 2 waiting, 4 per server, 5 seconds for all rules of a press. The token binds a digest of each value read. They are compared again after the action's own write, in the rehearsal and at the yes.

**Order with BILLED-CHARGE-1.** That packet is accepted and not in `packet/BATCH-263`. This slice is built without it and must join a batch only with it: without it a charge on an issued invoice can be archived and raised again.
