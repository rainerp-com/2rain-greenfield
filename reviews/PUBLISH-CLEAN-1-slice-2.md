Verdict: REVISE
1c9cbbf7a94ef23d3cf327c8d500fd664a5ef0c2

Slice 2 of PUBLISH-CLEAN-1, the difference f9fe040764..1c9cbbf7a9. By git only, nothing run. What is said of functions comes from db/schema.snapshot.json at this commit, which does not hold 0513 yet. One must, and it is about proof: I found no fault in the program or in the migration that does harm. The cure can be read as a difference.

RULE ZERO: no breach. Nothing names a type, page or trade, and the test makes its own type up.

## Must

**1. The proof for records left in the company's OWN environment is gone, and one test passes without testing.** Since this slice a killed check leaves its records in the trial place. So:
- test/postgres/company-set-up-check.test.ts kills a check, starts again, and says "the start took a company of a cut check for a real one" would show a fault. `companies_set_up_missing(t,e)` looks in the company's environment alone, so the left companies are never put to `leftByUnfinishedCheck`. Take that guard out and the test stays green: by the text, its control `company-of-a-cut-check` no longer turns red. The comment "they were live when the start judged them" is no longer true.
- No test I found leaves trial records in the company's environment by a killed check and then starts the new program. The accepted design asks for it (under Proof: "Trial records left in the company's environment the old way, then a start of the new program: none live"), and handoff-PUBLISH-CLEAN-2 lists it as not done. It is missing from what the handoff of this read calls still open.
The code for it is there and reads right: the clean-up at the start and by the worker looks in both places, and `#executeInTrialPlace` recovers the company's first. But this is what happens at every installation whose check is cut by the very stop that brings this version, and a fault there gives a company that is nobody's a row of the stock engine, or leaves trial items to be chosen.
Cure: one way in the test helpers to leave records as the older program did (a killed check called without a trial place still writes into the company's environment), used in company-set-up-check so that its control turns red again, and in a start that must leave none live.

## Shoulds

1. **Three controls have lost their place in the code:** `publish-clean-1-start-clears`, `publish-clean-1-running-check-kept`, and `publish-speed-3-left-live-refused` of another packet (PUBLISH-SPEED-3-CLEANUP). Their `original` text stood once at the base and stands nowhere now.
2. **A control for a guard of the database** (design, control b) is still owed: a version that the database itself refuses in the trial place, with the same code as before.
3. **Say in the record why `ownLeftoverRecordIds` asks the company's environment alone**, where point 5 of the design says both. It is right: the question it serves (`assertNoLiveRows`) asks the company's environment only.
4. **The design note** still says an empty pointer, one trigger, and that the federation service keeps its tests. Put it right with the record.

## The two facts other than in the design
- **No pointer row instead of an empty one: accepted, and stronger.** The database refuses to make one (`trial_place_never_live`), so there is nothing to swap. Only a trial place gets past `VERIFICATION_POINTER_MISSING`; any other environment without a pointer is refused as before. The pointer ID used there matches no row.
- **The federation service is gone: accepted.** Nothing in packages or apps called it. The three harnesses now prove each tenant in its own trial place, by the road that we ship.

## The four shoulds of the design's second read
1. Tests that the new check would stop: done. Both forgeries name themselves as executed, so they still get in and the witness still has to refuse them.
2. Who sees the trial row: done. Root and digest are held by the foreign key, `trial_of` by a definer. The publish in trial-place goes through the service's own logins.
3. Changed functions in the owner's list: no guard was changed; three other functions were (below).
4. The number: 0513, provisional.

## Guards that fall silent in a trial place
I followed each trigger function and each function that the interpreter and the check call to `active_release_pointers`, by the text. 306 functions name the pointer; 41 trigger functions reach it.
- **Runs for trial records and says nothing now:** `reservation_stock_keep` (change documents and occurrences of a reservation). With no release its plan is empty and it returns. What it refuses needs a booking on the same item or kind, and the check books nothing: no refusal is lost today. It is the one to name in the record, and the one that would matter if a scenario ever books.
- **Silent, but nothing for them to find:** `contact_change_stops`, `contact_open_link_count` (0 links; a trial record has none), `staff_linked_record_read` (nobody), `outside_suspend_archived` and `outside_access_lapsed` (they stop before the pointer: no door, no access), `booking_exchange_asked` inside `booking_linked_state` (no swap is asked), `freeze_legacy_approval_switch` (silent for a version not yet live by its own words).
- **Would be silent, not reached by a scenario:** `booking_guard_plan`, `stock_marks_fixed`, `booking_kind_plan` and those that stand on it.
- **Loud without a release:** `booking_guard_fixed_unit`, `booking_check_eligibility`, `booking_kind_suits` (STRICT), `docgen_raised_ended`, `stock_movement_complete` in a company with stock books.
- **Refuse as before:** those that ask whether the version at hand IS the live one (`hold_business_write_fence`, `progress_*`, `booking_kind_short`, `move_approval_release_is_active`). A candidate never was.
This is from the text. The author's list by track_functions is still right to make, for it shows what really ran.

## What I looked at hardest
- **Who sees trial rows:** the definer functions that ask by tenant and not by environment read people, robots, apps, calendars, waiting reviews, imports and workflow definitions; none reads records of a type. The three that list environments are changed.
- **Rights:** the copy takes the key of the role, the company of a membership and the one identity, and takes away what is gone. The triggers on those tables stay inside their own environment, so nothing of the company is suspended.
- **Which version goes live:** the company's row can name only itself or its own trial place, with the same root and digest. A root has one release in each place, so a proof that is taken again is the proof of this version. The staff worker takes one only when its witness holds the digest.
- **A stop between the rows:** the trial row is read without the workflow question; the programs are tried again; the company's row and its workflow rows are one transaction. Tested for both roads.
- **Storage changes:** moves go by environment, so old trial rows are not filled in; no step asks that a column is complete. `withLinksProbed` no longer sees trial links, and neither does PostgreSQL's own look at the stored rows under the same scope. The open test of a storage change over older trial rows should include a link from a type kept per company to a shared one.
- **The lock:** both places go by the lock of the company's environment, at every look.

## For the owner's list (from the migration)
- One column: `environments.trial_of`, with one key, one foreign key and one check.
- Two functions: `trial_environment` (the installer's login alone) and `trial_place_kept` (a trigger, nobody may call it).
- Four triggers: a trial place is one from its first moment or never; it has none of its own; nothing goes live in it; a proof was made here or in the trial place of here. One trigger changed: a trial place gets no pointer when it is made.
- The proof's foreign key now also holds the version and the result.
- Three functions changed, only to leave trial places out: `workflow_environment_ids`, `business_calendar_standing`, `staff_realm_configured`.
- No login, no right for a person, no tick, no clock. Nothing opens.

## At the join
0513 changes its three functions inside their standing text and refuses if that text is another: safe if somebody changed them before. A LATER migration that states one of the three whole again loses the exception without a sound.
