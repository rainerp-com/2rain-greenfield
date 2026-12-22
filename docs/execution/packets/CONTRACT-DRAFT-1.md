# CONTRACT-DRAFT-1 — a document the customer signs, drafted with the record type it belongs to

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Lane 2026-12-22, `packet/CONTRACT-DRAFT-1` from `origin/packet/BATCH-252`, with `packet/SIGNED-MOVE-1` merged. Design: RENTAL-JOURNEY-1, P3. No permission, role, grant, change kind or migration of its own (SIGNED-MOVE-1's is 0227 here, provisional).

## First question of the design: does ONE change set compile? YES
A record type, its customer link and stages, a contract template, a signature slot, its sign link and the `signed` guard compile in one change set, alone and together with a booked record (first two tests of `test/unit/contract-draft.test.ts`, through the real sandbox compile). Option A stands.

## Start (what exists, what is missing, the slice)
- Exists: the template, slot, sign link and `guardMove` members, each with its own form on the demo Customize screen and in the assistant.
- Missing: nothing drafts the four together, no signed-in form has them, a new template gets a random ID (so a saved design cannot be rebuilt), and a sign link refused any document that prints a date-time.
- Slice: `packages/customization/src/contract-draft.ts` (pure functions) and `apps/web/src/staff-contract-fields.ts` (the form fragment). Any record type with stages and a customer link can use them; BOOKED-STAGES-1 (P2) is the first caller.

## Claims
1. `contractMembers` drafts four ordinary members in a fixed order with IDs that follow from the record type and the names, so the same choices give the same bytes. `contractChoice` reads the choices back.
2. A saved contract is admitted only when its choices rebuild all of it: words, printed fields, signer, lifetime, guard.
3. The guard on the named action is always part of the design.
4. An amount in the record's own currency is refused unless the currency is printed too; a time kept without a zone is refused.
5. A document the customer signs may print a date-time (`date-time-field.ts`, one admitted position). The customer still reads nothing until each printed field's own disclose permission is granted.
6. The assistant drafts each of the four parts with the same bytes (four measured parity rows; no new exception).

## For P2
- `contractMembers(definition, entityId, choice, consentRevision)` and `contractChoice(members)` as in the design, plus `contractConsentId`, `contractConsentRevision`, `matchesContract`, `contractSentences`.
- The customer link needs `recipientScope: 'tenantShared'`; without it the drafter says so.
- Form: `contractFields`, `CONTRACT_CONTROLS`, `CONTRACT_CONTROL_LIMITS`, `staffContractChoice`, `staffContractControls`. The consent words may be 4000 characters, so the 200-character limit in `staffDesignChoice` must not apply to these controls.

## Owner may change
- Rulings O1 to O3 of the design are not used here.
- Consent words have no default; the owner types them.
- Amounts on the document are the typed ones and are not compared with the published prices. The form and the preview say so (P7).

## Decisions
- `action` is one of the choices, so any stage name can wait; P2 always passes its own Contract action.
- Fields are chosen by their label: the record type does not exist yet when the form is filled in.
- Letter paper, page numbers and an 8-hour signing invitation (the existing default) are fixed.
- Admitting a date-time in a customer link's printed fields touches `packages/canonical-model`. ADR-0087 already admits printing it, and a link must list every printed field, so the refusal blocked a printed time, not a new use. An older program refuses such a release by name.

## Not built (listed)
- The customer's name cannot be printed: a template prints fields, not links. The receipt names the signer.
- Printed text is at most 500 characters, the template's own limit; a longer contract needs more text blocks in the template form.
- An amount prints without trailing zeros (1,450.5), as on every existing template.
- The published price on the document (P7) and a contract added to a live record type from a signed-in form (P8).

## Found in another lane
`expected-red-live-target.test.ts` is red with SIGNED-MOVE-1 merged: its migration replaces `platform.signature_record_lines`, so controls `sign-slot-issuer-authority` and `sign-slot-wrong-signer` in `SIGN-SLOT-CUSTOMIZE-S2.expected-red.json` still mutate the retired copy in 0138. SIGNED-MOVE-1 or the join must point them at its migration. Not edited here: that lane owns the file.

## Controls
`test/evidence/CONTRACT-DRAFT-1.expected-red.json` (4): contract-any-consent-words, contract-without-guard, contract-bare-amount, contract-zoneless-time.

## Gates
On the tip merged with BATCH-252 0cf8313d3 and SIGNED-MOVE-1 ac26059ea, Node 22.22.2, 2026-12-22 (sandbox):
- typecheck, eslint and prettier on touched files, `regen-shared --check`: clean.
- `contract-draft` 10 and `ai-builder-parity` 27 unit tests: 37 of 37. Neighbours (date-time, document template, signature, signed move, booked record): 134 of 134.
- PostgreSQL `test/postgres/contract-draft.test.ts`: 3 of 3 (208 s). The passkey answer is supplied, not performed.
- Four controls run red and restored, 10 passing before and after.
- Architecture `repository-hygiene` and `expected-red-live-target`: 24 of 26. One red is the finding above, also red on SIGNED-MOVE-1 alone. The other needs a real Docker (`docker ps`), also red on BATCH-252 alone in this sandbox.
- Not run: the full CI matrix, SIGNED-MOVE-1's own PostgreSQL file on this tip, the schema snapshot after 0223 became 0227, and any browser click (this lane mounts no form).

## Test it yourself
1. `node --import tsx --test test/unit/contract-draft.test.ts` (half a minute): the one-change-set compile, the rebuild, the refusals and the form.
2. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/contract-draft.test.ts` (about 3 minutes): Agree is refused; the customer reads a PDF with the agreed times, the amount and its currency, signs; Agree works.
3. By clicking: once BOOKED-STAGES-1 is joined, "New record with a booked period" on the signed-in Builder shows "Document to sign".
