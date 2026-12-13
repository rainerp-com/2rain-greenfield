# LINE-BILL-FORM-1 — Bill stored line amounts from Customize

Status: evidence_ready, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

## What changed

Owners choose the source, receivable, customer, currency and line amount together from a release-derived list. The form sends a listed choice and a button label. The existing document generation binder validates the selected rule. The user reviews the named customer link before activation. Ambiguous choices are withheld and a stale selection fails closed.

The form covers a stored amount with a header currency, a single customer and no per-line tax or account selection. It creates a rule for drafting a separate invoice. It does not issue an invoice, gather multiple sources, grant access or add a rental-specific module. Create-from remains the document generation option offered by the AI drafter.

## Checks

- The [rental discovery test](../../../test/unit/rental-customize-discovery.test.ts) exercises authored and normalized applications, the form and its emitted declaration, collision handling and the joint isolated compile with check-in and rental charges.
- [Setup and forms](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49033935985) and [customer label controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49033931339) passed at e546b425c. The [initial controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49033236858) remove the form and substitute the amount selection. The [earlier focused run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49033231841) includes PostgreSQL invoice generation.
- Astra reproduced indistinguishable customer links on 6e03a419a. The corrected picker and approval text passed at e546b425c. Where the editor retains too few header labels and the choices cannot be distinguished, the pair stays unavailable.
- See the [rehearsal guide](../audits/RENTAL-CUSTOMIZE-GAPS.md) for the test boundary. A signed-in owner building and running the whole setup from scratch is still unverified.

## Connected setup

The inspection now supplies Customer, Currency and Take from through the existing create mapping. The rental example uses test declarations exclusively. A second test authors Project milestones and Consignment charges against a Fee note in one workspace. It checks both distinct line amounts, parties, currencies and parent relations, then applies both billing rules. This checks setup. It does not exercise posting for those examples.

## Local rehearsal on December 12

The [connected setup test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49036686360) passed at 9cc6c83df. A separate disposable demo used the real Customize service to draft, approve and activate the 39 changes in six groups. A new document and its posting rule initially failed to save together. The rehearsal activated the document first and included its posting rule in the next group. The subsequent POSTING-BATCH-1 fix at 5d3649c2d passed [the same-change posting test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49037780271) separately.

The operation gateway exercised approval, staff acceptance, a tracked booking, linked handover and return, inspection and repair creation. The completed test period produced a CAD 135 rental draft and a CAD 85 repair draft for one customer. Repeating repair billing left the original invoice and line intact. Chromium showed the amounts on the draft lines and blank header totals. Confirming the parts slip in Chromium took one unit from the warehouse, verified by a posted balance of 9 after opening with 10.

These are local demo results. The [walkthrough](../audits/RENTAL-CUSTOMIZE-GAPS.md) distinguishes programmatic setup from signed-in authoring and lists the actions still untested in that journey.
