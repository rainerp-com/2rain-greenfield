# UX-LIST-CARDS

- **Status and tip.** READY; accepted by the lane lead. Tip: `HEAD` of `packet/UX-LIST-CARDS` (main 1292f2e2d merged in with a two-parent merge; SECTION-BLOCKS-s1 goldens regenerated).
- **Rule 17.** any list row on a narrow screen becomes a priority-ranked card.
- **Rendering.** The title and status lead. Up to three labelled facts wrap in priority order. Remaining values stay in the accessible HTML or their existing disclosure.
- **Interaction.** The record link and corner selector have 44 px targets. Actions fill the footer, task inputs remain available, and row tones retain their tint and bar.
- **Businesses served.** Rentals, field service, distribution, logistics and fabrication use the same card.
- **Scope.** Cards use the 900 px ledger breakpoint. Scrolling `scrollTable` grids and document-editor draft lines keep their existing layouts.
- **Merge note.** Main's UX-CUSTOMIZE-SHELL opened a second compact container block; the UI-CUSTOM-1 conformance parser now reads every compact block.
- **Test it yourself.** At 390 px, select a row, follow its title and try its row action. Before/after shots: lane-U `ux/ci-before` vs `ux/ci-after-cards` (a phone list holds about twice as many records per screen).

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46283081451
(Full on 9363fa930, the two-parent merge of main 1292f2e2d; this record commit only changes the record. Earlier commercial-job timeouts were runner speed, per the orchestrator.)

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UX-LIST-CARDS","base":"4d076d159557b4302f061cc317509aca32f0d88a","head":"dff091e85a66dda4a976e678eb72208021774680","changedPaths":["apps/web/src/compact-card.ts","apps/web/src/component-registry.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-composition.ts","apps/web/test/browser/composed-application.spec.ts","apps/web/test/browser/order-lists.spec.ts","apps/web/test/browser/surface-grammar.spec.ts","apps/web/test/surface-runtime-contract.test.ts","test/architecture/surface-grammar-conformance.test.ts"],"symbols":[{"path":"apps/web/src/compact-card.ts","name":"compactCardFacts"}]}
```
