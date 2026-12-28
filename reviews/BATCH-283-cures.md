Verdict: REVISE
d9a1b6ec00c44defb019816a57b443c1864b29fc

One blocking point, a small one, in a test. The migration itself is right: I found no case in which a link judged with its page gets another answer than by itself.

## Blocking

**B1. The control for "only who may send sees the list" can no longer go red, and this commit points it at the new text as if it could.**
`test/evidence/LINK-DAYS-1.expected-red.json:280-283` (`link-days-list-asks-the-right`), `test/postgres/customer-link-days.test.ts:1152-1155`, `db/migrations/0393_links_in_one_question.sql:81`.
- The control takes out line 81 (`AND coalesce((SELECT can_issue FROM ...contact_command_authority_on_page...`) and expects "a person who may not send these links read the records".
- That sentence hangs on `assert.rejects(listed())`. The SQL never refuses; without the right it returns no rows. The refusal comes from the application before the SQL is asked: `links-again-source.ts:229` names `northstar.contacts:permission.issue`, `engine-rests.ts:145` refuses it, `askRights` answers null. So with line 81 gone the test stays green.
- On main (8cbfe2c74) the test asked `deepEqual(await listed(), [])` of the function itself, and the control bit. SMART-LIST-1 (6bef623da) turned it into `rejects`. The same happened in `read-link.test.ts` and `read-link-clicks.test.ts`, so nothing else proves it.
- What goes wrong: a later rewrite of `contact_links_ended` drops line 81. Rosa has the files right at Harbour but not the right to send links. A second caller of the function (it is granted to `north_star_runtime`), or one slip in the source's rights, tells Rosa every customer who got a quote. No test says so.
- It counts because it is a control on rights, and it is the kind note 76 asked to search for in every control file touched.
- Tried to disprove it: the rejection cannot depend on the SQL's rows, because the unchanged function raises nothing and an empty list is not a refusal.
- **Cure (test only):** beside the 60 links, take the issue right away and ask the database directly with `bothWays`. Both `pages.flat()` and `alone` must be `[]`, with the sentence "a person who may not send these links read the records"; then give the right back. Let the control kill that assertion.

## The five questions

**1. Same judgement? Yes.** Final definitions followed: `document_granted` 0048; `document_fields` 0124, over 0130 and 0364; `document_app` and `document_storage` 0060; `live_role_reads` 0379.
- `document_grants_of_page` against `document_granted`: the same three joins, the same three `revoked_at IS NULL`, the same "membership for all, or for this company". The key joined with a space is safe: `current_policy_permission_grants_shape` (0025:41) allows no space. A NULL right or resource, and any other company or 'shared', goes to the original.
- Fields: read once for view, download and paper; a missing right is kept as JSON null and handed back as NULL. Any other type (the contact) or action is asked as before.
- Design and tables: the live one, `page[6]` for the paper's own, anything else as before. `page[6]` and `issued` change together, before the judging, so a page over several designs is right. A paper without a design falls to the live one, as before.
- Own records, hidden fields, the tick: `roles_that_read`, `only_own_records`, `staff_linked_record_read` and `document_boundary_granted` are still the originals; only their inputs come from the page.
- One difference in time only: the caller's transaction is a plain BEGIN, so the original saw a right taken away in the middle of the page and the copy keeps what it read at the start (about a second). It tells nothing: the list compares the policy's version in its own snapshot afterwards and refuses (`engine-source-list.ts`, `held.policyVersion`), and sending asks the originals.

**2. Text replacement: nothing missed.** I compared all 18 copies with their originals in `db/schema.snapshot.json`: identical once turned back, one overload each, no call to an original left. Volatility, `search_path`, owner and SECURITY DEFINER (only `contact_command_authority`) are kept.

**3. Rights: right.** Every new function is revoked from PUBLIC and granted to nobody; no default privileges in the migrations. The application cannot hand in a forged page. `contact_links_ended` keeps its signature and grants.

**4. Drift: guarded for the 18, not for one.** `judgesAsOne` (`ended-links.ts:184`) turns each copy back and compares it with the original as it stands after ALL migrations, so a later change of `contact_version_allowed` alone goes red in `customer-link-days`. See F1 for the one left out.

**5. Branches.** None of the four changes one of these functions.
- `BUTTON-ACTS-2` (0393_expired_lot_keys), `ROLE-SHARED-2` (0393_role_shared_wall) and `BATCH-284` (0393_workflow_proposals) each have their own 0393: renumber, and derive the snapshot again. `CLASSIFIED` moved in all three.
- `BUTTON-ACTS-2`, `BATCH-284` and `SCREENS-JOIN-1` moved the pin `targets` to other values: take it again after the join, never pick one side.
- `BATCH-284` puts back the clock note 77 took out (`engine-source-list.ts:246` and `:415` there). It merges without a conflict, because this file is again as at d11d42a25. Rule on it at that join.
- `SCREENS-JOIN-1` has no 0393.
- Also with a 0393 of their own: SMALL-CURES-1, TIME-RULES-1, BOOKS-GAPS-1, SCAN-1, BILL-CONTROL-1. None changes these functions.

## Filed

- **F1. `document_grants_of_page` (0393:35) is a second, hand-written copy of `document_granted` and nothing compares them.** A later migration gives a membership a last day and changes `document_granted`; Dana's ended on Friday; on Monday the list still names the customers. Sending is refused, for it asks the original. Smallest gate, best with B1: for every person, company and stored (right, resource), `document_granted(c,p,r) = (document_grants_of_page(c) ? (p||' '||r))`, with one revoked role, one revoked grant and one membership for a single company in the scene. Let `judges.open` cover this function too.
- **F2. The scene "both ways agree" has one person, who may do everything.** Not in it: a role kept to its own records, a hidden field, the tick, a one-company membership, a revoked role. The word-for-word check and my reading carry these today. Run `bothWays` once more as a person with such a role.
- **F3. `b283-page-judges-as-one-link` goes dead after 26 January 2027.** By my reading its red comes from "By telephone" (sent on the moved clock, 12 January, 14 days), the one link whose record moved on. After that day nothing in the scene differs under the mutant. Add a link sent on the real clock whose record then moves on.
- **F4. "Not yours" is refused by the application**, and the SQL is asked for one company only. That the SQL keeps the other company out is read, not proven.
- **F5. More than about 200 ended links** (1.2 s for 50, five seconds in all) still says "too much", where main showed 50 at a time. The old record said this was open; the new text dropped the sentence. Put it back with the new number.
- `b283-page-reads-the-design-once` is aimed right: without its line every judgement reads the design and the count passes 16.

**The pin `targets`: the sentence is true, and the move is right.** The whole catalogue entry stands in the offer (`popup-actions.ts:384`, `engine: entry`), and the only change under `packages/canonical-model` and `packages/customization/src` since the pin was last confirmed that reaches it is `shows: ['record','figures']`. No code reads `shows` to draw or decide anything. The button was offered before (note 48).

**The three other files: nothing weakened.** `staff-revise-after-lapse` gains a case and gets its refusal back with the old sentence. `record-part-pages.ts` hands over `placed`, which the real page always does. `engine-source-list.ts` is again exactly as at d11d42a25.

## Not read
The bodies of `document_path_unchanged`, `document_record_revision`, `contact_paper_ended`, `contact_decision_edge` and `statement_capture_allowed` (not copied, still the originals). The rest of the snapshot diff. The product code behind note 79. The full diffs of the four branches: only their migrations, `engine-source-list.ts`, the pins and the classified count. Nothing was run: whether the controls go red is reasoned from the code.
