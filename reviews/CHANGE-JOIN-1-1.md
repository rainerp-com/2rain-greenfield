Verdict: REVISE
eca8ed85c9fbf1aa3cb2d8954127418cb903a9db

CHANGE-JOIN-1 through the first three slices on 955b5576ec. Independent Git read including the three original reviews, the migrations and the joined chains. I ran no tests.

## Must

1. Keep the company with the current value. `storedIn` in `module-runtime-interpreter.ts` at 15024 reads the first record with that ID in the tenant and environment. A local record with no link can borrow a populated link from another company when edited or restored at 15072. The reverse can let a required link be cleared at 21619. Pass the locked company to every such read and use the already scoped `priorLink` for the clear check. In `record-creation-occurrences.ts` at 32 pass the company to `refuseUnasked` too. Its aggregate in `musts-asked.ts` currently counts another company's blank twin and can roll back good work. Leave genuinely shared types alone. Prove both directions on matching IDs.

2. Keep the same company at the request for approval and the action itself. `record-facts.ts` at 1071–1093 takes the first matching ID without its company. `missingBeforeYes` is passed only type and ID, although the request already has `record.company`. Carry it through and also use `given.company` in `textFact`. A local action must never proceed because someone else filled in their own box or link. Show the refusal and unchanged state with a populated twin and the successful local press with a blank twin.

3. `asked-before-yes.ts` treats a string of spaces or invisible characters as a value and can accept an explicit empty value by looking at a prior one. The request's argument check only checks text length for this move. The final move uses `showsText` and cannot use the approval. Test a direct request with spaces, invisible text and a clear over a saved value. Distinguish an omitted argument from a supplied one, applying the final check before asking for approval. Keep zero and No.

4. The joined part has 21 unit files without recorded times. `unit-parts.test.ts` allows ten. Refresh from measured runs. Complete the required build, type checks and tests on the resulting code.

## Other findings

I found the signed-action refusal, the disclosure of who may write the field, both walls around a single closed part, the check that the editor can choose the required link, the hidden-field check and the protection for a calculation that sets a value. The two-design check considers roles, restrictions and approvals. A posted rule uses its own ending. The direct change refuses a supplied difference or leaves. The twelve made-up chains retain records and requests through upgrade and return.

The central compiler and execution changes stay general. 10,417 control originals in 883 manifests occur once each. The 3,461 migration entries are 3,345 classified plus 116 named. All 915 database shards are listed. Three older reason controls were deliberately removed. Their underlying tests remain. New controls should exercise the company checks above.

## For the owner

The changes let a company end earlier changes, ask for a value on new records and change what an action needs. A mistake could bypass a required check, reveal whether another company filled in a field, or stop a good record. Keep real sign-in closed. No new table, login, role or business right. Where an action asks for a field, whoever can press it can write that field even without ordinary edit access. A link still needs its own right.

* In 0512 the internal functions `without_words`, `release_asks` and `asks_otherwise` compare what an action asks. None is granted to an application login. `under_way_kept` takes back affected approvals. `platform.under_way_before` reports what waits. `move_approvals_taken_back` is rebuilt for `north_star_module_runtime` to tell the requester what changed. `move_approval_answers` marks stale decisions. `staff_member_closed_part` and `staff_part_waits` keep the new choices closed.
* In 0513 `only_tried` distinguishes records tried in setup and has no new caller grant. `musts_lacking` lets `north_star_runtime` and `north_star_activation_verifier` count blanks in the tenant and environment during a switch. `must_label` gives a field name to `north_star_module_runtime` and `north_star_runtime`. `staff_member_closed_part`, `staff_part_waits` and `staff_change_admitted` keep these choices closed alone and together.
