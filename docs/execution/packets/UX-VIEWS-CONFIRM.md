# UX-VIEWS-CONFIRM

- Status — READY; accepted by the lane-U lead (non-Critical). Merge note: displayFieldValue moved to field-value-format.ts here; main's displayInstant change was applied there. Adds a seam gate allow-list entry and an importer pin (orchestrator read: OK).
- Implementation and golden tip `a936dc90fd372b53b7ec1497925a36c4737878dc`.
- Blocks — every view switcher uses one tab grammar, every displayed value uses one field formatter, and every confirmation offers a safe way back.
- Businesses served — equipment rental, distribution, and field-service dispatch.
- Scope — shared server-rendered presentation and return navigation. Confirmation uses the existing grant and submission flow.
- Test it yourself — at 390 px switch collection views, select a Board stage and read a card date. Tab to reveal the skip link, apply Map filters and pan, then open a confirmation and follow Cancel back to the originating page.
- Owed — lead’s before/after screenshots and full CI. The existing isolated Map upgrade compile timed out twice locally.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306574254
(Full on c29fef775, after the two-parent merge of main 52cef7342 with goldens regenerated; this record commit only changes the record.)

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UX-VIEWS-CONFIRM","base":"7d7dd48d83b90e91d591f80f70c5dddc4583af4a","head":"a936dc90fd372b53b7ec1497925a36c4737878dc","changedPaths":["apps/web/src/board.ts","apps/web/src/component-registry.ts","apps/web/src/ledger-styles.ts","apps/web/src/map-view.ts","apps/web/src/surface-runtime.ts","test/fixtures/section-blocks-s1/golden-renders.json","test/integration/surface-data-binding.test.ts","test/unit/customization-map.test.ts","test/unit/surface-assets.test.ts"],"symbols":[{"path":"apps/web/src/board.ts","name":"boardSlots"},{"path":"apps/web/src/component-registry.ts","name":"renderViewTabs"},{"path":"apps/web/src/ledger-styles.ts","name":"LEDGER_STYLES"},{"path":"apps/web/src/map-view.ts","name":"readMapSlots"},{"path":"apps/web/src/surface-runtime.ts","name":"renderConfirmationTransition"}]}
```
