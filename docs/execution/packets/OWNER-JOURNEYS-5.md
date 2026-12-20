# OWNER-JOURNEYS-5 — The owner alone builds and runs a sale by clicking; the purchase stops at the payment design

Status: STOP (the purchase cannot finish: on this tree the staff worker's release verification refuses the supplier payment design every time — a defect in release verification, Critical code another topic owns; the sale and the second-approver case are built and green)
CI tier: pending full
Base `7d5fecbbd` (origin/packet/BATCH-248A) + `5bf6eae41` (SOLE-OWNER-APPROVAL-1; its migration renumbered 0206 → 0209) + `df801c155` (OWNER-JOURNEYS-4). Branch `packet/OWNER-JOURNEYS-5`. No migration, no permission or grant, no Critical file edited. No workflow dispatched.

**Start.** Exists: OJ4's clicked cycles (`owner-clicks*.ts`), but the designs were forms the test posted, approved by a second person picked by a stored id, saved through a draft writer the test hosted (`staff-browser-fixture.ts`, `fixtureHostsStaffDraftWriter` 8). Since then the staff ERP saves and submits (`staff-main.ts erp`, STAFF_ERP_DRAFTING), the worker prepares and publishes, and a sole owner may approve their own design (SOLE-OWNER-APPROVAL-1). Missing: journeys on the processes a deployment starts, designs clicked, approval by visible name. Slice: a deployed fixture mode, a design click driver, both journeys and one second-approver case on them, the long-list fix. Follow-ups: F1 below; a design row on Decisions named by its record type rather than its diff text (F3).

## Claims

1. **Sale** (`owner-clicks-sale`, passes): "An automated test, acting as the owner in a real browser, built and ran a sale by clicking only. The hosting company installed the company and invited the owner (two operator steps). Against the staff ERP, identity and worker processes started from `staff-main.ts` with their own database logins, the owner clicked the first warehouse; designed on Customize the order (customer link, lines, Quote and Charge, product link, stock issue at moving average cost, slip limit, customer invoice), the customer receipt, the source request (supplier, supply plan) and the arrival (priced receipt); sent each for review, approved each on Decisions as the only person who may approve (passkey), and saw each live in the sidebar. Then, as OJ4: books, chart, stock accounting, product and parties, receiving 10 at CAD 2.50, an order for 6 taken at CAD 15 cost, the invoice for CAD 33.06 and the customer's payment applied; the books ended with CAD 33.06 revenue, CAD 15 cost of sales, CAD 10 of stock, nothing owed. One server process; no sales tax; changes adding storage reviewed under the documented STAFF_ERP_DRAFTING=on."
2. **Second approver** (`owner-clicks-second-approver`): the owner invites a person on Staff (enrolment link handed over; the person enrols and signs in in their own browser), names them second approver by the Decisions row showing their name, sends a clicked design; Decisions no longer offers it to the owner; the person approves it by its row's words (passkey); it goes live; storage shows their approval and no own approval.
3. **Purchase** (`owner-clicks-purchase`, red on this tree): source request, arrival and supplier bill are clicked, self-approved and live; the payment design ("Outgoing funds") is refused by the worker (F1), so the purchase steps are not reached. Not claimed: a purchase, or "2 of 2".
4. Debts in every journey: `operatorInstallsTenantWithCompany` 1, `operatorInvitesFirstOwner` 1, nothing else (`assertDebts` exact): `fixtureHostsStaffDraftWriter`, `designsPostedNotClicked`, `reviewerIdReadFromStorage`, `designChosenByStoredId` are 0 and fail the journey if recorded. In deployed mode the fixture never opens its installer writer, drafting service or publisher (a step reaching one throws).
5. One-for-one: the page's own request log equals the ERP listener's for the whole journey (design stretch included; Decisions and enrolment are the identity origin, allowed, not logged as ERP). Any console error, failed resource or error answer fails it.
6. Product fix (own commit, unit test): a closed list of more than five options showed option ids in the box; it now suggests and shows the option's words and the form reader maps words naming exactly one option back to it (`component-registry.ts`, `surface-runtime.ts`).

## Findings (the steps a person could not do)

- **F1 (blocks the purchase).** Page: Customize, "Your review requests". The owner sees "Refused: an internal check stopped it three times; the details are in the staff worker log." Worker log: first attempt `MODULE_ARCHIVE_RESTRICTED` on `custom_source_requests_supplier` during release verification's probe cleanup (a probe supplier archived while a probe source request is live), then every retry `VERIFICATION_PROBE_RECORDS_LEFT_LIVE` (bookkeeping drafts, arrivals). Three of three runs, unloaded too. OJ4's own purchase, unchanged, fails the same way on this base at its first design (in-process preparation). Missing block: release verification must archive every probe record before its parents and not leave them live (`release-verification-service.ts`, `verification-cleanup-order.ts`, PUBLISH-SPEED-3-CLEANUP / PUBLISH-RETRY-1). Critical; not changed here; no honest stand-in exists.
- **F2.** Decisions shares one allowance of 30 requests per 15 minutes per source address (`/choices`, `/review`, `/begin`, `/finish`, `/receipt`); a person waiting for a change there runs out. The journeys wait on Customize's request line instead.
- **F3.** A pending design's row on Decisions is its diff text cut at 160 characters ("customize · Entries of \"Source requests\" count toward …"); the journeys pick it by the record type's name in that text. The request line on Customize says "Linked change" for every design.
- Getting to Decisions: Customize says "Ready on Decisions" without a link; the owner types the identity service's address (as home is typed).

## Controls (`OWNER-JOURNEYS-5.expected-red.json`; OJ4's re-pointed)

- New, each run red then restored green in the lane: `long-list-words-exact` (the reader takes the first option for any words: unit test red); `second-approver-owner-not-offered` (0209's sole-owner rule ignores other approvers: the clicked second-approver journey fails with "the owner was offered their own change beside a second approver").
- OJ4's ten, re-pointed (test names; the beside-the-browser requests moved to after the designs and after `watch`; `purchase-click-designs-counted` now proves the retired hosted writer cannot return unnoticed). Run here: `sale-click-location-beside-browser`, red then restored (the restored run is a second passing sale). The six purchase controls validate but cannot run while the purchase is red (F1); the other sale ones were not run (time).

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.23.5)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on every touched file: clean. `regen-shared --check`: current. `expected-red validate`: OK (4532 entries, 401 manifests).
- Unit: long-list-words 2/2, customize-screen + sole-owner-sentences + from-blank-debts + close-in-order + ui-gaps-1 (26/26 together). Integration `surface-data-binding` 166/167: the one red, SECTION-BLOCKS-s1's golden (only the release content hash differs), is red on BATCH-248A itself (checked on a worktree of `7d5fecbbd`), not this packet.
- PostgreSQL, each file run alone at the final code: `owner-clicks-sale` 1/1 (441 s: sign-in and warehouse 78, designs 335, then 34), `owner-clicks-second-approver` 1/1 (151 s), `owner-clicks-purchase` 0/1 (F1, three of three runs). The sole-owner blank-company test 1/1 on the merged tree (with the Location helper's words).
- Not run: full CI and any hosted runner; the browser spec (`apps/web` Playwright; its round trip changed); other PostgreSQL files that use the edited fixture or click driver (non-deployed mode keeps its old path; `createLocation` now posts words); Node 22.22.2 (no digest test touched); the full-replay schema snapshot. `check:schema` on the merged tree: PASS (209 applied, 209 verified).

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-sale.test.ts` (about 8 minutes): `ok 1`, the phases and `debts: {"operatorInstallsTenantWithCompany":1,"operatorInvitesFirstOwner":1}`.
2. Same for `owner-clicks-second-approver.test.ts` (about 4 minutes).
3. `owner-clicks-purchase.test.ts` shows F1: "Outgoing funds was refused: … an internal check stopped it three times"; its diagnostics print the worker log.
4. To watch: `headless: false, slowMo: 300` in `test/helpers/staff-browser-sign-in.ts` on a machine with a display.

## Decisions

- Deployed mode binds the ERP and identity processes to 127.0.0.2 on the realm's ports; the test's listeners on 127.0.0.1 forward requests unchanged (an ingress) and keep the ERP log. Linux loopback only.
- The click driver's wait for a page answer is 60 s (a Customize preview compiles the design; 15 s failed under two parallel journeys).
- Live is what the owner sees: the record type's entry in the sidebar after reloading home.
- Edits outside this topic, minimal: `staff-preview-client.ts` posts the offered words "Warehouse"; the browser spec's round trip expects "West" in the box and the option id stored.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-JOURNEYS-5", "base": "004245b38de907584a161a3e9a6ef4394c98b40d", "head": "a4dfb742b15e33f7036600b0b02adc418ee84e36", "changedPaths": ["apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/browser/surface-data-binding.spec.ts", "package.json", "packages/postgres-provider/src/customization-service.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/OWNER-JOURNEYS-4.expected-red.json", "test/evidence/OWNER-JOURNEYS-5.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/owner-clicks-purchase-designs.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-deployed-processes.ts", "test/helpers/staff-preview-client.ts", "test/postgres/owner-clicks-purchase.test.ts", "test/postgres/owner-clicks-sale.test.ts", "test/postgres/owner-clicks-second-approver.test.ts", "test/unit/long-list-words.test.ts"], "symbols": []}
```
