# FORMS-UX-1 — the generic record form reads as one calm column, says what is wrong where it is, and ends with Save and Cancel

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47630119068
Tier: ordinary (no Critical path; presentation only, the write contract is untouched)
Base: `origin/main` `3ce189bc5` + `origin/packet/FORMS-UX-DESIGN` · Code tip: `33dc15ded`
Design note: `docs/design-notes/FORMS-UX.md` (slices 1, 2, 4, 5; phone controls from 6)

## Claims

1. Every field of the generic form is `<div class="form-field" id="form-field-N">`; its control names a hint line (when one exists) and an error line in `aria-describedby`; the `<label>` still wraps the control, so `for`/`id` is not needed.
2. A `Fields marked with an asterisk (*) are required.` legend shows only when a required mark is drawn (`renderFormFields`).
3. One column, at most 40rem wide (`#surface-record-form .form-fields`); number/date/time/boolean controls cap at 14rem, selects at 24rem. Pure CSS: no class or attribute churn on `.form-field`. Two-up is not offered (see owed 2).
4. A refused save draws an error summary (`There is a problem`, one link per bad field, focus moves to it) above the form, an inline `Error: …` line under each bad field, and keeps the existing `role=alert` banner (`#record-form-validation`, `data-form-validation-refusal`) and the typed values. A blank required field says `Enter a value for <Label>.`; any other refusal repeats the rule's own message.
5. With script, the browser's own required pop-up is replaced by the same summary and inline lines (the `invalid` event is intercepted, `required` stays); typing a valid value clears that field's message. Without script nothing changes: native validation and the server refusal still work.
6. The command-bar slot holds one `Save`, a `Cancel` (record when editing, list when creating) and a status line; it is seated after the fields at every width and sticky on a phone. A surface without the slot still shows no Save.
7. On submit the button is disabled and reads `Saving…` (also in a `role=status` line); a second submit is ignored; Ctrl/Cmd+Enter submits through `requestSubmit`; leaving with an unsaved edit raises `beforeunload`, leaving after Save or with nothing typed does not.
8. On a phone (container ≤800px) form controls are 44px tall with 16px text; Save stays full width, Cancel is the quiet row above it.
9. The write contract is unchanged: `operationId`, `idempotencyKey`, `recordId`, `expectedRevision` and every `empty:<field>` companion render as before (existing pins green).

## Gates

- `tsc`, `eslint`, `prettier --check` clean. `test/integration/surface-data-binding.test.ts` 156/156; `test/architecture/surface-grammar-conformance.test.ts` 28/28; `apps/web/test/browser/surface-data-binding.spec.ts` + `surface-grammar.spec.ts` 58/58 in the sandbox (Chromium via `executablePath`).
- Preflight green except `records` (shallow clone in the sandbox, re-run after unshallow) and `lock-observability` (a process-state race in the sandbox; untouched by this change).
- Pre-existing red on main, unrelated: three `…byte for byte` integration cases (service-use / s3a-ii-b / s3a-ii-c) fail identically on `origin/main`.
- Full `ci.yml` on the tip, twice (same SHA `33dc15ded`, no browser job red in either). Run 47627578289: only the Postgres advancement test timed out at 300s. Run 47630119068 (URL above): only Postgres shard 57 `rental-invoice-journey` failed (`openItemPost.unearnedSuppliedLine`, server-side, passed in run 1), so reachability and the gate went red with it. Neither touches forms; main is green. Not re-run a third time: a fresh full is the orchestrator's call.

## Pins updated in the same commit (assertion kept or strengthened)

- `surface-data-binding.test.ts`: `aria-describedby` now `form-field-N-error record-form-validation` plus the inline error and summary markup asserted; blank-form field count matches `<div class="form-field" id="form-field-N">`; the relation-select form page carries exactly one script and no inline handler (was: no script); new legend/id test; one `Save` with Cancel and status in the command bar.
- `section-blocks-s1/golden-renders.json` regenerated (only the page head hashes moved).
- `composed-application.spec.ts`: Save still inside `record:commandBar`, plus Cancel visible.
- `surface-runtime.ts`: the shared client script is now included on a form page (`data-record-form-save`).

## Controls

None authored: no silent-harm claim (nothing here changes what a form submits). New behaviour assertions are the three `FORMS-UX-1` browser cases and two integration cases, run green; an expected-red manifest is owed only if the orchestrator wants one.

## Screenshots (`docs/execution/screenshots/FORMS-UX-1/`)

`before-` and `after-` `form-create-{1280,390}.png`, `form-refused-{1280,390}.png` (the every-field-kind master form, refused by the server with the browser check off); `after-client-messages-{1280,390}.png` (script-drawn summary and inline message). Made in the sandbox by the `FORMS-UX-1 evidence` browser case (`FORMS_UX_EVIDENCE_OUT=<dir>`); before = `origin/main`, after = the code tip.

## Test it yourself

Open any New form (Party, or a Customize record type). Press Save empty: one summary, focus on it, a link jumps to the field, the message goes when you type. Fill it, press Ctrl+Enter: the button reads Saving…. Type then try to close the tab: the browser asks. On a phone width Save is pinned at the bottom.

## Owed

1. Field `help` text: the canonical model has no such field (needs the layout/field definition, the compiler projection and Customize `addField`/drafter). The hint slot (`fieldHint`, `data-field-hint`, hint id in `aria-describedby`) is rendered and dormant until it lands.
2. Two-up only through Customize layout: no layout column property exists; needs the same definition change.
3. Slice 3c reference pickers (Party's id text boxes) — wiring in `formReferences` outside this block; not touched.
4. Per-field server messages: the refusal carries `fieldIds` and one message; inline text is that message (or the own-worded required line). A per-field map is a small contract addition.
5. Hint sits under the control (the label wraps the control, as Polaris does), not between label and control.
6. Not done: blur validation, long-text counter, "Save and add another", sticky bar on desktop, slice 6 sections, slice 7.
7. The existing refusal banner is styled as green success (`operation-feedback`); not changed here.
