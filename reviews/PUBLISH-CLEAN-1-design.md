Verdict: REVISE
4d6a92aa5cf276d4bebb786c129f05ac219e0a4d

Design of PUBLISH-CLEAN-1 slice 2 (docs/design-notes/PUBLISH-CLEAN.md). Read by git only, nothing run; what is said of the database comes from the migrations and not from a live one. The way chosen, a second environment of the same tenant, is right, and better than the three others. Two musts, both short; code may begin when the note says them.

RULE ZERO: no breach. It is the platform's own check; no type, page or trade is named.

## Musts

**1. A stop between the two evidence rows, for a design with a workflow.** Point 3 keeps the programs of workflows in the company's environment, point 4 lets the next try take the trial row. Today's code cannot do both. `read()` in release-verification-service.ts asks, for a design with workflows, also for their evidence under the SAME environment and evidence row (`assertWorkflowEvidence`, table `workflow_verification_evidence`). In the trial environment there is none, so the trial row cannot be read and every later try of that version is refused. An evidence row is never deleted, so nobody gets out of it. If that question is only left out, a second harm follows: a company row is stored without its workflow rows, and is refused for good by the same question. (The federation service refuses designs with workflows for this reason; it cannot be used as it is.)
Cure, in the note: the trial row is read without the workflow part; when it is taken, the programs are tried again in the company's environment; the company's evidence row and its workflow rows are written in one transaction, as today. Proof: a kill between the two rows, for a design WITH a workflow, by Customize and by the staff worker; the next try goes live without the scenarios being run again.

**2. What a check left BEFORE this slice stays in the company's lists for ever.** Point 5 looks for left trial records "in the trial environment by the same code". Records of a check that was cut under the program of before, for instance by the very stop that brings this one, stand in the company's environment, and then nobody looks there: slice 1 would be undone for them. They are live items and locations that people can choose.
Cure: the clean-up at the start and by the worker (`unfinishedChecks`, `clearUnfinishedChecks`), the recovery before a check (`#recoverLeftovers`) and `ownLeftoverRecordIds` look in both environments; `leftByUnfinishedCheck` (the set-up of companies at the start) keeps asking the company's. Proof: leftovers written in the company's environment the old way, then a start with the new program: none live.

## Shoulds

1. **"Would fail there, loudly" is not so for the database.** Guards that read the live pointer go QUIET when it is empty. `reservation_stock_keep` stands on `trust_business_change_documents`, so it runs for every trial record: with no release it has no plan and returns. `booking_guard_plan` and `stock_marks_fixed` go on without a plan and without marks, and say nothing. 756 of 756 passing cannot show this, for a quiet guard passes too. I found no scenario that one of them refuses today (the check books nothing), so it is no must. Write the sentence as it is, list the pointer readers that a scenario reaches with what each does at "no release", and make control (b) a refusal by the database and not only by the gateway.
2. **Let the database hold the link between the two rows.** The foreign key asks only that the named execution exists: any tenant, any environment, another root. The migration can ask that it is the row itself or one of its own trial environment, with the same release root and the same result digest. The federation service, which nothing in packages or apps calls, needs a word then.
3. **The name of the trial environment.** `ensureScope` finds an environment by (tenant, slug) and takes what it finds. Make the slug from the environment's ID, and let `ensureScope` refuse one with `trial_of`, so that no start ever serves from it and none takes it for a company's.
4. **Trial rows count against a limit of the whole table.** `module_table_exceeds` counts without tenant or environment; above 10,000 rows the search key of a type is not rebuilt (SEARCH_KEY_REBUILD_ROW_CEILING). With up to 870 locations at a publish that is about 12 publishes of a large design. It is so today and this slice makes it no worse, but the note should say it, for 2b is its cure.
5. **Rights.** "Equal" includes the role's key (rules leave roles out by key) and the company a membership is limited to. Copy the one identity the check runs as and nobody else.
6. **2c** (the proof of the live version counts for another) changes what goes live unchecked. It needs its own design and read; this verdict says nothing for it.

## What was asked, and the answer

- **Is the check weaker?** Same plan, same interpreter, same tables, constraints and archive. Only should 1 differs.
- **What asks for the tenant alone?** I went through the last text of each function in the migrations by pattern, not by hand: about 3,100. Only two name `platform.environments` (`workflow_environment_ids`, `business_calendar_standing`), and point 6 has both. Those that ask by tenant alone are about people, robots, apps, calendars, approver rights and waiting reviews; none of them reads a record of a type, and a trial environment holds no workflow definition, app or staff account. Two more look over whole tables: `module_table_exceeds` (should 4) and `module_links_unmatched` (trial links stay inside the trial environment, so they match). The list that the note promises before code is done is still right to make, from the real database.
- **What would a second environment change?** The moves of stored data go by environment, so old trial rows are not filled in; no step asks that a table is complete, so nothing is refused. Triggers on memberships, roles and grants stay inside their own environment: giving and taking rights there suspends nothing of the company.
- **May the company's evidence name an execution elsewhere?** Yes: ADR-0033 allows it when the whole result goes over unchanged, with its digest and its derivations.
- **Staff worker.** Its witness is kept under the company's release, before both rows; a trial row that somebody else wrote does not carry its digest and is refused. Right, if the trial row is taken only after that question, as the note says.
- **ANSWERS-SIGNED-1.** What a person signs names the company's evidence row and its digest. Both stay, so nothing signed changes its meaning.
- **"The same release root".** A root has one release in an environment (`ensurePersistedRelease`), so this is no weaker than today. The trial candidate needs a release ID of its own: IDs of releases and of evidence are unique over the whole database.
- **ADR-0013.** The package revision is kept by tenant, so both candidates rest on one revision with the same parent: nothing in the lineage changes.

## For the owner's list
The list in the note is complete for what it plans: one column, two functions (one for the installer alone), one trigger. With should 2 comes one more check in the database. Nothing opens, nobody gets a right.
