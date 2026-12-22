Verdict: REVISE
SHA reviewed: eb23f5e7e2fcaa0015f205b9b797f132a22207ec

Read only, nothing run. Base `packet/BATCH-251L` b242149d0; the packet's own commits plus the hand-resolved merge 8c66e7c40.
One blocking defect. The permission, review, migration and two-people parts hold on reading.

## Blocking

### B1. An owner can hide the only way back, and the page tells them they can undo it
Where: `packages/customization/src/apply/menu-visibility.ts` `applyMenuVisibility` (the only refusals are the opening page and the last list) and `menuVisibilityOffers` (offers Locations like any list); `apps/web/src/component-registry.ts` `menuTerms` ("A later change can show or hide the lists again").

The signed-in Customize page is reached one way only: a Location's page, More, Customize.
- `packages/domain/src/app/builder.ts:557` mounts one Builder, on `location_detail`. The shipped `app.authored.json` holds exactly one `archetype: builder` surface, `location_detail_preview`.
- `surface-runtime.ts` sets `customizeHref` only on that paired record page.
- Nothing else links to a location. In the shipped definition no action, queue or search target names `location_detail`; the top-bar search opens orders, receipts, shipments, stock transactions and items only; a Location value in another list is a filter link, not a link to the location.
- The `/?customize` screen is the demo's; the signed-in composition root does not pass it. BATCH-252 and BATCH-253 add no other entry.

Scenario: a service company with one location ticks "Locations (Location)" with the other lists it never opens. The preview, the draft and the approver's text show no warning. It is approved and goes live. Locations leaves the menu (it sits under Settings), and with it the only clicked way to Menu, to every other Customize form, to staff roles and to "Send for review". The owner cannot show Locations again, or change anything else in the application, unless they kept a location's address. No error is ever shown. The assistant can draft the same choice.

The packet's own tests build this state and pass: `staff-menu-review.test.ts` sends `hide = [ORDERS, LOCATIONS]` for review; `menu-visibility.test.ts` "five or fewer" keeps only two stock lists. The clicked journey never hides Locations, and its `openBuilder` helper itself starts with `sidebar('Locations')`.

Fix expected, either one:
- (a) One generic rule beside "the last list": a choice is refused when no list left in the menu opens a record page that carries Customize (the list's record type has an active record page paired with a `builder` surface). Refuse in words ("Locations is how you open Customize, so it stays in the menu"), leave it out of the form's and the drafter's choices, and check it on a platform update too. Find it by the pairing, never by the name Locations.
- (b) Give Customize an entry of its own that no menu change can hide, shown only to a person who holds the Customize grant. That is a bigger edit; if chosen, prove by clicks that Locations can be hidden and shown again.

Tests that would catch it:
- Unit: `change([location_list])` is refused, and `menuVisibilityOffers` does not offer it. With a second list whose record page has its own Builder, it is allowed. Move LOCATIONS out of the two tests above.
- A control that removes the rule and goes red on that refusal. For (b): hide Locations by clicks, go live, open Customize by clicks, show it again.

## The four questions asked

1. **Hiding is not a permission: holds.** The change writes `workspace.menuHidden` and nothing else. No query, grant, role or policy reads it.
   - Direct link: opens as before for whoever may read it; a person without a role gets the same refusal (the journey compares both).
   - Search: the top-bar search still finds and opens records of a hidden list.
   - Today: the queue goes, in the sidebar and on Warehouse too. Metric cards stay.
   - Assistant: still reads and names the hidden list and its records. It never reads the key.
   - Role guide ("Where things are"): still lists it (N3).
   - The form, preview, review text and drafter guidance all say hiding does not restrict access.
2. **The way back: does not hold.** See B1. Today and the last list are protected.
3. **The approver's text: holds.** `menuLines` compares the two releases, not the request, and writes one line per list that leaves or returns, with its queues and "for everyone, in every company". I found no cut or limit in `renderReleaseDiff`. See N1 for two lists with the same name.
4. **Two people at once: no lost change.** Saving compares pointer, release and fence under the release lock, and the page has its own stale check. When one change goes live, the other's prepared review stops being offered (`staff_release_terms` joins on the live pointer and fence) and the worker answers STALE. An older saved choice does not reopen, because its parent is no longer live. The second person must tick again on the new menu. See N2 for two people who tick the same lists.

## Migration 0223, line by line
- `staff_release_terms` equals 0217's body except the one clause (compared by diff). The 23 hours, no plan, no generation, author, withdrawn, lapsed and by-name rules are all kept. `CREATE OR REPLACE` keeps 0055's REVOKE from PUBLIC.
- `staff_reviewable_without_storage`: IMMUTABLE, not SECURITY DEFINER, search_path set, revoked from PUBLIC, NULL gives false. No grant or table.
- `change ->> 'kind'` admits one patch only; a change set stays refused here and in the worker.

## Non-blocking
- N1. Two lists with the same label cannot be told apart in the preview or by the approver: `menuTerms` and `menuLines` leave out the menu group, which the tick boxes show. Add the group.
- N2. The payload holds only sorted IDs, so two people who tick the same lists on the same menu produce the same bytes. The second gets `CUSTOMIZE_DRAFTED_BY_ANOTHER`, which `staff-menu-draft.ts` turns into "refused", and the page answers 403 permission denied. That is untrue and gives no way forward if the first person never sends theirs. Show the service's own sentence.
- N3. `learn-guide.ts` `placesOf` still lists a hidden list under its menu group as "Where things are". Leave it out or say it is not in the menu.
- N4. Today's "Recent documents" and "Due this week" are built from the queues, so hiding Invoices also drops due invoices from "Due this week". The preview names only the queues. One more sentence would make "Hiding only changes the menu" true.
- N5. "Records are counted in the company you are viewing" is not true for lists all companies share (Items, Locations, Customers and suppliers): those counts have no company.
- N6. In 0223 `$.hide[*] ? (@.type() != "string")` runs in lax mode, which unwraps an inner array, so `hide: [["x"]]` should pass the SQL shape. The TypeScript schema refuses it first, so nothing reaches a reviewer. `strict $.hide[*]` closes it.
- N7. In `app-server.ts` the ROLE-PUBLISH-SIGNED-1 comment for `previewRole` now stands above `previewMenu`.
- N8. The record's "Test it yourself" step 5 (tick every list) would expect the new sentence once B1 is fixed.

## Controls
All ten new controls remove the protection they name. Two are narrower than their claim:
- `menu-change-widens-a-role` proves "writes nothing else" by adding a role edit. It is a real failure of the byte comparison, but it does not show who can read what. The journey's before-and-after answer does that, and no control covers it.
- `menu-today-hidden` switches off the whole landing check, so "so many lists hidden that another launcher opens first" has no test of its own.
The re-pointed older controls keep their mutation: only file and anchor changed, and the two texts naming `saveStaffRole` now name the helper. The record says they were NOT run; they must run red before the batch lands.

## Join notes
- **Reader rung 120 is taken twice.** FILL-FROM-FILE-2 has `LAYOUT_FILL_SURFACE_READER = 120`, this packet `MENU_VISIBILITY_SURFACE_READER = 120`, same family. `rungTable` throws at load, so it cannot slip through. Give one of them 121 and regenerate; `release-repository.ts` tests its own number for equality, so change the constant only.
- **Migration 0223 is taken three times.** BATCH-252 uses 0223 to 0226. APPROVAL-FORM-2 has its own 0223 that creates the SAME function `staff_reviewable_without_storage` and also restates `staff_release_terms`.
- **The silent risk is in that pair.** The second `CREATE FUNCTION` fails loudly. But if it is only turned into `CREATE OR REPLACE`, the later file wins: this packet's text would drop `requireApproval` and APPROVAL-FORM-2's own clause in `staff_release_terms` (its header says it adds one). The later migration must hold both kinds and that clause, and all re-pointed controls must point at it.
- Both packets edit `STAFF_REVIEWABLE` and the no-storage branch in `customization-service.ts`, and the same older controls.
- BATCH-253 rewrote the `own`/`draft` conditions in `surface-runtime.ts` and the form counting in `app-server.ts`: keep `menu` in every "one choice at a time" test.
- Shards 184 and 189, `CLASSIFIED`, `package.json`, `ci.yml` and the snapshot are derived: regenerate them.

## Not verified
- Nothing was run: no test, control, compile or browser. B1 is from reading the shipped definition and every link builder in `apps/web/src`; a clicked run would settle it in minutes.
- An owner-built record page might be given a link to a location through a form I did not read. A blank company has none.
- That release roots differ over hide, show, hide (APPROVAL-ADMIT-1's finding B): I rely on the journey, which shows one list again and goes live.
- The regenerated schema snapshot beyond the two functions; case MV01 with a real model; a real platform update.
