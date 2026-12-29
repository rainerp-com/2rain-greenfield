Verdict: ACCEPT
53375702d272a25aaf7c346f8e9d38744f0b5b47

START-1, the owner's table of rights, held against migration 0403 function by function (read by the orchestrator; not the code read, which comes at CODE FINAL).

Right: the three new functions and every changed one a login can call stand in the table, with who may ask; three grants to north_star_runtime, no other; the new table has row security and no grant; a clock gives nobody a right they do not have; all of it closed in a signed-in store.

To cure, no second read of the table:
1. NOBODY IS TOLD. `workflow_owner_of` falls back to whoever approved the live release without asking whether that person still belongs to the company. When the named person has left, or nobody was named, and the approver has left (or is no member of this company), a failed run belongs to somebody who will never look. Then it belongs to everybody who may stop a run in that company: the notice, the failed list and "is it yours" say so, and the row reads "nobody looks after this workflow; name somebody". Test with a made-up type: approver ended, nobody named, a run fails, a second approver is told once; the other company is told nothing.
2. The table says in one last line which functions changed that no login calls: workflow_definition_digest, workflow_bind_release_approval, workflow_run_proposals, staff_workflow_starters (whoever's clock began a run counts as the one who entered it, so their own yes is no second person's), workflow_started_type.
3. `workflow_own`: say in the plain words that somebody who may stop a run can also name themselves.
