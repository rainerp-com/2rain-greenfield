# MENU-VISIBILITY-1 — charter and design: hide a list from the menu with a Customize block

Status: DRAFT 2026-12-21, for the owner's go. The owner chose a Customize block over an owner setting on 2026-12-21. Do not start until batch 250 is on `origin/main`: it carries migration 0217, which this work builds on. Slices 1 to 4 do not need STARTER-INSTALL-1; slice 5 does. References were read at `origin/packet/BATCH-250B` `7a754fc1c` (0217 at 250C); re-check them at the start.

## Outcome (owner's words)
"I pick lists my company does not use, see what will change, and send it for approval. They leave the menu for everyone. Nothing is deleted, and I can bring them back the same way."

## Design
1. **One change, many lists.** A new kind, `saveMenuVisibility`: lists to hide and lists to show. One change carries the whole choice, because a signed-in review holds one patch and the worker admits change sets only for the Builder's fixed shapes. A list on both sides, an unknown list, or a change that alters nothing is refused in plain words.
2. **Stored on the list** as an optional workspace key, `menuHidden: true`. ADR-0047 §7 allows an optional key without a new language version; it takes a new surface reader rung, so an older runtime refuses the release instead of showing the wrong menu. `navigationModuleId` and `icon` on the same schema are the precedent. Two conditions keep it that way: showing a list **removes** the key (never `false`), and normalization never fills it in. Either one would need a new language version, which is a STOP. The conformance ledger gains obligations for the key. The existing options do not fit: `contextual` is refused for a list that owns pages (sales orders own 19), `retired` breaks links, and `setup` only moves a list to Settings.
3. **One rule for the menu.** `isNavigationSurface` exists four times: `packages/compiler/src/projections.ts`, `apps/web/src/surface-contract.ts`, `apps/web/src/surface-runtime.ts` and `packages/dev-tooling/src/surface-grammar-conformance/index.ts`. All four must agree, including when five or fewer lists remain and the compiled menu tree is null. An empty group disappears.
4. **The app still opens on Today.** `landingSurface` finds Today through the menu tree; with a null tree it opens the first surface instead. Hiding many lists reaches that case, so fix it here. Today itself cannot be hidden, and at least one list must stay.
5. **Queues follow the list.** A queue on Today, in the sidebar or on the warehouse screen is not drawn while its list is hidden, and returns with it. Put the rule in one helper and use it at every read of `launcher.tiles`: in `surface-runtime.ts` the page digest, previews, counts, sidebar and queue order; in `surface-launcher.ts` the digest, `launcherTiles` and the drawn tiles. The queue's own declaration is not edited. The Warehouse screen may be hidden like a list; the starter leaves it only "Put away". A metric card stays, because someone chose to add it.
6. **Only the menu changes.** Permissions, direct links, pickers, record pages, reports and imports work as before. The screen says so: hiding is not a way to restrict access.
7. **Everyone, every company.** The menu belongs to the published app, so the choice covers all companies in it. The preview says so.
8. **The preview** names each list that leaves or returns, the queues that go with it, and how many records it holds in the company being viewed (and says that other companies are not counted), so nobody hides open work unknowingly. An unreadable count says "unavailable", never zero. The approver reads the same list names in the reviewed change.
9. **Undo is a second reviewed change** that shows the lists again. The signed-in version has no roll-back button (only the demo screen and an operator command have one). Do not promise one.
10. **Platform updates.** The choice is replayed. A hidden list the update removed needs nothing and must not block the update. A new list the update adds appears in the menu.

## What signed-in publishing must accept
- `STAFF_REVIEWABLE` (`packages/postgres-provider/src/customization-service.ts`) gains the kind on both channels, through the normal `#admitChange` path that `saveStaffRole` uses.
- The same file refuses a prepared change without storage unless it is `saveStaffRole` (`withoutStorage`, in `#prepareRequest`). Add this kind by name there too, and give it a plain title in `packages/postgres-provider/src/change-title.ts`. Search for every other place that names `saveStaffRole`.
- `staff_release_terms` shows a reviewer a change without storage only for `saveStaffRole`. One migration, next free number, adds this kind **by name**, starting from the newest body (0217). A general rule for changes without storage belongs to step 5 of the plan.
- No new permission or grant. The author needs the existing Customize permission. It adds no storage, so it should not need `STAFF_ERP_DRAFTING=on`; prove that.

## Slices, in order
1. The kind, from `scripts/new-change-kind.mjs`: key, rung, apply, replay, review sentence. 2. The four menu rules, landing and queues. 3. Signed-in admission and the migration. 4. A "Menu" panel on the signed-in Customize page (compose as `roleDraft` is in `apps/api/src/pilot-composition-root.ts`), then a clicks-only test: hide, approve, check, show again. 5. The distribution starter offers a filled-in choice: built-in sales orders, purchase orders, customer invoices, vendor bills and expected receipts. First check what the stock and buying lists still read from the built-in orders, and report it.

## Critical set and review
`db/migrations/**` is Critical: one design read of this charter before slice 3, one Critical review after. The rest gets the ordinary review.

## Controls (one failing-first check each)
1. A third kind without storage is still not reviewable (`staff-review-without-storage-any-kind`). The migration replaces the whole function, so re-point **every** `test/evidence` entry that changes that function's text, not only this one. 2. A hidden list still refuses a person without permission and still opens for one with it. 3. With five or fewer lists left, the menu omits hidden lists and the app opens on Today. 4. A queue on a hidden list is not drawn, and returns when shown. 5. An update that removes a hidden list still goes through. 6. A person who may not customize cannot send the change by a direct post.

## STOP and report
A new permission or grant; a general rule for changes without storage; a new language version; a control that cannot be made to fail honestly.

## Not in this packet
**Queues for the starter's own lists**: its own packet. A useful queue needs a saved view with a filter; owner-built lists start with none, the signed-in version cannot publish saved views yet, and Today holds six queues at most. Until then Today keeps only "To reorder" once the built-in lists are hidden. Also out: reordering or renaming menu entries, menus per person or role, and retiring the built-in records.

## Lease and gates
Owns the new kind's files, the migration, the Menu panel, the tests and this packet's record.
Bridges allowed: in `packages/canonical-model/src`: `schemas.ts`, `surface-workspace.ts`, `reader-rungs.ts`; the four menu-rule files above; `surface-launcher.ts`, `component-registry.ts`, `app-server.ts`; `packages/customization/src/render.ts` and `patch.ts`; `change-title.ts`; `pilot-composition-root.ts`; the admission lines of `customization-service.ts`.
Collisions: STARTER-INSTALL-1 shares four of these files, so do not run the two at once. OWNER-APPROVER-1 works in the review code of `customization-service.ts`: land after it, or agree the order first.
Gates: CI green; `scripts/check-records.sh`; `node scripts/regen-shared.mjs --check`; a scored assistant case for the kind (no waiver).

## Test it yourself (the writer completes this with exact commands)
Hide "Sales orders", approve it, and see it leave the menu and Today. Open an old order by its link. Show the list again, approve, and see both return.
