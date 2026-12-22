Verdict: ACCEPT
9b853e1eee64fe3c1c495e52ac743c9f34725856

Base cacd284d7 (packet/BATCH-251L). Six commits, no merges, no migration, no grant. Reviewed by reading only; nothing was run.

## Blocking defects
None. I found no way for this diff to sign for another ID than the one shown, to widen a read, or to weaken the limit, the passkey check or who may decide.

## What was traced
- Signature: `intentFrom` still stores the IDs, and `finish`/`manage`/`staff_issue_decision` are untouched. `begin` makes the link words again for the IDs in the request and compares the digest (person, tenant, environment, act, both IDs, sentence). A vouched name for another ID or kind is refused in `nameWords`. For a role, the database's own terms digest is still what is compared; the name can only add a refusal.
- Changing a choice in mid-flight: every pick and ID edit either clears the review or bumps `asked`; the submit signs the body whose words it printed. A late `/review` answer for an earlier choice is refused by the field comparison.
- People: `people` starts from the rows `staff_review_choices` (0208) already returns for this session and re-reads only those IDs. Paging follows the same (name, ID) order.
- Contacts and companies: the ordinary List query, under the person's own policy. `staff_record_link_state` has no permission check of its own, so I checked whether "Linked to" got wider: the contact page already shows it to anyone holding `party_read`, the same permission the list needs, even when invoices and orders are withheld. Not wider.
- Company roles: `grant` takes exactly two targets and `revoke` one (0118), so the one-sentence summary cannot leave out a second person or role.
- Wait: the ERP's `staff login unavailable` is raised only in 0049, only for the address bucket (0047's own refusal has other words). The account/passkey count in `finish` still uses the plain `spend`. A refused request does not move the window, so the minutes stated are true.
- Bodies: 25 names fit the 64 KB request and 256 KB answer limits; a contact name is at most 240 characters, the seal's own limit.

## Non-blocking notes (none silent; the first four are worth a small follow-up)
1. `staff-identity-http.ts:610,190`: linking by name costs four requests of the new `names` allowance (find people, `/chosen`, words on return, words on press). With 30 per address per 15 minutes, the 8th link in a row is stopped (requests 29, 30, then 31), and `chosenOnLoad` turns that refusal into "That choice can no longer be used. Choose the name again.", which is untrue and hides the wait. Show `error.message` when the answer says wait. Test: spend the allowance, return with a choice, expect "Wait N minutes".
2. Same cause: a link by typed IDs now also needs `/link-review`, so an owner who used up `names` cannot link at all until the window ends; before, only `source` counted (15 links). The record says the existing allowances are unchanged, which is true of the numbers but not of how many links fit.
3. `staff-identity-http.ts:161`: "Nobody to choose by that name. A person is listed here once they have enrolled their passkey." is false for a full approver and for the owner, who are enrolled and never listed (the record lists this; the screen does not). Say that they are not listed and their Staff ID can be typed.
4. `staff-names.ts:129`: "Give Ann the role Clerk in Harbour" does not say that it replaces the role Ann holds there now (0118 revokes every other active role for that person and company). The terms below show only a "previous Role Version" ID, as before. Since the record tells the owner to read the first sentence and confirm, add "instead of the role they hold now" when `previousRoleVersion` is set.
5. Unlink: after a pick the page shows the "Link ..." sentence; the "Unlink ..." sentence first appears together with the passkey prompt. True and bound, but hardly readable in time.
6. `/seal-names` is guarded like `/exchange`: no Origin, no Sec-Fetch-Site, a live ERP session. A program (not a browser page) holding a person's ERP cookie can have any name vouched for, for that person only. The comment "a name can never be shown beside another ID" holds only while that cookie is safe. The contact channel already signs its server-to-server calls (`verifyContactChannel`); the same would close this.
7. Names go into the sentence as stored. Line breaks, direction marks or a name such as "Sam (W-02 · ID ...)" are not neutralised; the real ID always follows.
8. Staff page: Enter in "Search people by name" presses the first button, "Invite staff member". With the name boxes empty it only says "Unable to verify"; with them filled it starts an invitation (passkey still needed).
9. "Person: ..." / "Company: ..." above the form stays when a pending decision is picked from the list or an ID is typed over. The review below is right.
10. `surface-runtime.ts:5567`: archived and inactive rows are dropped after the page of 25, so "Nothing you may read matches" can appear beside "More names match".
11. `app-server.ts` answers every failure of the names page, also an unreachable identity service, as "permission denied".
12. After a link is confirmed, the two ID boxes and the old sentence stay filled until the page is opened again; a second press shows new words first and the database refuses a double link.

## Controls
All six `original` texts occur once, and each replacement removes the protection it names. I also counted the 47 control texts (older ones included) that point at files this diff changes: each still occurs exactly once.
- `wait-never-names-an-account` is genuine for "the account limit keeps the plain refusal". It does not show a difference between a known and an unknown passkey: under the mutation both would say wait.
- `picker-people-already-offered` covers people only. "No contact the person may not read" rests on the browser test's last step (403, no row), with no control of its own.

## Generic, authority, owner's rulings
No industry word in runtime code. No Customize change kind, nothing for the AI drafter to match. No tax, variance ledger or currency ruling. Listing full approvers is correctly left to the owner.

## Join notes
- Trial merge with `packet/BATCH-252` (331600a0f): conflicts in `ci.yml`, `package.json`, `repository-hygiene.test.ts`, `reachability-producers.ts` (regenerate) and one import block in `surface-runtime.ts` (keep both sides). `staff-identity.ts` merges by itself; keep the `wakeStaffWorker` call.
- Trial merge with `packet/STAFF-PUBLISH-SET-1`: conflicts in `app-server.ts`, `package.json`, `reachability-producers.ts`. Its `designs` on a review pass through `reviewInWords`, which spreads the reviewed row.
- Shards 77 and 95 are provisional; BATCH-252 already put a 60 s file in 95.
- OWNER-REPAIR-1's helper (`owner-clicks-repair.ts`) types the IDs and presses the same buttons. By reading it still works; rerun its journey after the join.

## Not verified
- No test, control, type check or lint was run here; the record's counts are the lane's own.
- Gap 11 ("Requested by" shows a name) is claimed closed on the base by OWNER-APPROVER-1; I did not retrace it.
- The look on a narrow screen, and a real browser's passkey prompt over the words.
