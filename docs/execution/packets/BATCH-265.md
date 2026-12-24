# BATCH-265 — the real sign-in: who may send which change, a signed yes in a workflow, housekeeping, the Customize page, the assistant's limit, and a customer's own rate; everything ships closed

Status: BUILT (all pieces joined; full CI green on 6b7499f00; after it only one control names one more test)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51531530843
Branch `packet/BATCH-265` from `origin/packet/BATCH-264` `0c6c7c0b2`, merged again at `4203ad9ce` and at its final head `e25d9fb3e`. Integrator lane: no new feature. Critical by content: permissions, four migrations with functions of the sign-in, one workflow file. No workflow dispatched, no PR, no model call.

## Merges, each its own commit
1. SIGNIN-YES-1 `87ad469e0`. 2. SIGNIN-KINDS-1 `867f54507` (accepted while 1 was being joined). 3. SIGNIN-CARE-1 `d2bbd966a`. 4. SIGNIN-PAGE-1 `b9cfb4fca`, with its lane's own reader of the KINDS table and its final record. 5. SIGNIN-KEY-1 `924441140`. 6. EXT-FIELDS-1 `2a549f7fb`. All joined: `1e981ca94`.

## Numbers
- **Migrations:** 0276 staff_workflow_decisions, 0277 staff_change_admissions, 0278 housekeeping_and_reversal_by_hand, 0279 assistant_spending (each 0272 in its lane); EXT-FIELDS-1 and PAGE bring none. No two of them, and none of 0272 to 0275, replace the same function; each restated one starts from its last text (0208, 0209, 0054, 0240). Next free: 0280. **Readers:** none taken; next free as in BATCH-264.
- **Shards:** 721 files in 311. 32 is the bound of one evidence download and 33 suites end in 1: that download is two, by the digit before it, as BATCH-264 did for 2; the bound and its test stand. **This changes `.github/workflows/ci.yml` after the join review.**
- Tables 337, CLASSIFIED 1917. The schema picture was made anew on 279 migrations. In this sandbox a cluster with `en_US.utf8` sorts differently from GitHub's image; one with `C.utf8` gives BATCH-264's committed picture byte for byte, so that one was used.

## With nothing opened, how every kind of change is answered
| Change | Page | "Describe a change" | Worker and SQL |
|---|---|---|---|
| `addField` | yes | no | yes from the screen, no from the assistant |
| `requireApproval`, the form's exact shape | yes | yes | yes |
| `requireApproval` with entered values, or on edits | no | no | no |
| `saveStaffRole` | no, its own form | no | yes, with the delegation rule |
| `changeSet` | no | no | only the ready forms' shapes |
| every other kind | no | no | no |

Settings `STAFF_ERP_CUSTOMIZE`, `STAFF_ERP_ASSISTANT`, `STAFF_ERP_CHAT`, `STAFF_WORKER_HOUSEKEEPING` are off when absent; the tables of kinds, workflow decisions, limits and the chat are empty. **One thing works without a switch** (accepted with SIGNIN-CARE-1): a person who may post journals can confirm a due reversal by hand.

## Binding notes, answered
- **YES.** The list asks who may decide before it cuts; a starter whose step goes to a second person sees it, reads so and may only decline.
- **CARE.** The demo's host reports the job before it posts, so its cards say "automatically".
- **KINDS.** The walk sees every nested object (five values of a report were unseen, all read-only). Approvals on edits count as live approvals for `extendLifecycle` in both walls. New here: `perLinked` of MANY-MAKERS-1 (one press makes a document for each of many records) had no answer; it is closed until its own review.
- **KINDS with PAGE.** One list; `changeIsOpen` asks `everyKindOpened`; no kind may be in a set made on the page.
- **KEY.** "Describe a change" is counted for the signed-in person; without a limit, or with 0, it makes no call and says why. Found here: such a change did not tell its reviewer that the assistant helped; now it does, and the sentence fits both ways of helping.
- **KEY, after the join review (`3e08d9964`, product code, read and accepted at `0697430fc`):** an architecture test was red, because `staff-chat.ts` imported a list from `packages/domain`. The chat now reads the built-in types from the live release and promises no Undo on them; an owner's own types follow the release. It asks before every change, as before.
- **EXT-FIELDS.** A quantity never comes back as money or in another unit; the check when a review is prepared has its test and control.
- **General rule (nothing stricter for a recorded change), each piece looked at:** YES, KINDS, CARE, PAGE and KEY change nothing in the compiler. EXT-FIELDS-1 makes it accept more; its refusal of a returned currency or unit is asked of the change being drafted, approved or prepared, never of a recorded one.

## Gates
- **Final tree (`0697430fc`):** typecheck; production build; prettier and eslint on touched files; `regen-shared --check`; `expected-red validate` 6463; `check:schema` PASS (279); `compile-perf-combined` 5, `logistics-discovery` 90, `staff-assistant-record` 1 (each first red here on a time limit under load, green on a quiet machine); `migrations` 10, `query-filter-lowering` 2, `tax-catalog` 44 (the last two are red here on an `en_US.utf8` cluster, also on BATCH-264).
- **First full run https://github.com/rainerp-com/2rain-greenfield/actions/runs/51507990495 on `d965ace17`:** 345 jobs green, the ten journeys below among them. One red (and with it the summary job), the page budget: Today opened a transaction of its own for the notice of waiting reversals (5 transactions and 49 statements against 4 and 43). Cured after it (`journal-reversals.ts`): the notice joins the page's read snapshot; measured 4 and 42, no ceiling moved. The final head runs in full once more in its pull request (365); only that run counts for the queue.
- **Second full run https://github.com/rainerp-com/2rain-greenfield/actions/runs/51523019620 on `5a8d34626`**, begun at 06:18Z: four jobs red, in tests only. Three (`mirror-undo`, `-locks` and the merged part) took "today" in Vancouver while their company is in Edmonton, which differs from 06:00Z to 07:00Z; `mirror-undo-world.ts` takes Edmonton's day now, and U0 and U1 were green here at 06:42Z. One (`staff-assistant-record`) waited 15 s for "Save draft", which compiles first; it waits 90 s now, as `staff-builder-preview.ts` does.
- **Third full run https://github.com/rainerp-com/2rain-greenfield/actions/runs/51531530843 on `6b7499f00`:** green.
- **Architecture, 43 files:** green but for six tests this sandbox cannot run: four need Docker, two a user that is not root. Files behind `test-lock-observability` in their part ran green on `3e08d9964`, not again at the end.
- **PostgreSQL, green on the joined product code** (`1e981ca94` or later, YES's own file on `7f59142f8`): `staff-workflow-decision` 25, `staff-open-kinds` 1, `staff-customize-page` 3, `staff-chat` 1, `staff-assistant-spending` 1, `staff-housekeeping` 7, `staff-reversal-by-hand` 7, `staff-signin` 10, `customer-own-rate` 3, `returned-amounts` 1, `returned-amounts-review` 1, `ext-fields` 2, `ext-links` 1, `standing-authority` 15, and 16 short files that read the catalogue. On the final tree again: `staff-open-kinds`, `staff-chat`, `staff-chat-deployed`, `staff-chat-browser`, 1 each. Before the last joins: `staff-open-sets` 1, `staff-housekeeping-work` 7, `ledger-document-post` 24, `ledger-cost-objects` 8.
- **`owner-clicks-*`:** 21 of 31 green, none red. **Not run:** `part-for-record`, `part-purchase`, `purchase`, `put-back`, `rate-card`, `reached-percentages`, `rental`, `repair`, `return-credit`, `sale`. The orchestrator stopped the long local gates at 04:00Z.
- Red here first and put right: a new table's answer for a merge (`merge-points-at`), for a robot (`standing-authority`), the count of staff tables, the installer's own transaction (`run-commit-check`), the import above.

## Controls for GitHub: the review's list of 143, and four more
`ci9-shard-estimate-table-drift` (its declared words were older than batch 258's two matrices; corrected), `evidence-download-unbounded` (it now joins the downloads of 3 and 4), `batch-264-charge-beside-rent-changes`, `hn-later-step-hides-the-way`. In the list, `kinds-mixed-set` has a new declared text: its test asks the list itself now (SIGNIN-KINDS-1 `796acce5e`, tests only).
Red and restored here: all four `batch-265-*`, `kinds-way-round-approval-of-edits` and `-worker`, `signin-item-1-runtime-writes-no-evidence` (with its own sentence), `workflow-yes-other-company-hides-nothing`, `ci9-shard-estimate-table-drift`, `evidence-download-unbounded`, `kinds-mixed-set`. Stopped before its end: `workflow-yes-starter-is-told`.

First run on GitHub, 51502325306: `kinds-no-second-writer` and `kinds-set-loosens-approval` went red with other words than declared (the migration's number from before the join; an earlier assertion of the same test that rests on the same line). Both name the real words now and run once more. `sk1-chat-acts-without-a-press` survived there: since `3e08d9964` the signed-in chat promises no Undo on built-in types, so its example asked for a press for another reason; its test is now a unit test (`test/agent/assistant-endpoint.test.ts`) with a change that can be undone. `workflow-yes-own-entry-through-a-chain` and `workflow-yes-pushes-nothing-off` went red as they should, at an earlier assertion of the same test (the starter's own list) than declared; both name it now. The list and the yes read one function, `staff_workflow_starters`. The second one makes four tests of the file red, all read from a run with the mutation (07:45Z), and names all four now.

## Listed
- S1: the Decisions list shows 16 waiting steps in all; a limit per company before anybody opens the kind. S2: who started a run is asked for each waiting run before the cut to 64; only a cost, only once opened.
- What each piece's own record lists as open.

## Not verified
- Every control not named above, until its run on GitHub ends (51502325306); the older `staff-*` files not named; the full unit suites (only the 19 unit files touched or named, and `assistant-endpoint` 28).
- The replay picture (`fresh-tenant-full-replay-schema.snapshot.json`): its generator did not end within 30 minutes here. The file is BATCH-264's; SIGNIN-KEY-1 found it unchanged by its own migration.
- A real AI provider, a real passkey device, a real signed-in customer company.

## For the owner, two sentences each
- **Which changes may be sent.** There is now one list of the kinds of change a signed-in person may send for review, and it holds what it held before. Opening another one takes a command that names your yes.
- **A yes inside an automation.** A step that waits for approval can be signed with a passkey, for exactly the figures shown and once. It is closed: automations stay off.
- **Housekeeping.** A journal with a "reverse on" date can be reversed by hand from that day, so the month can close. The system does it by itself only after the installer opens that job with your ruling.
- **Customize page.** The whole Customize page exists for signed-in people, with "Send for review" and no Approve. It is switched off.
- **The assistant's costs.** Every question to the AI provider is counted against a monthly limit first; without a limit nothing is sent. The chat needs its own opening for one company that agreed in writing.
- **A customer's own rate.** You can add "Own hourly rate" to a customer and bill a job at it; a customer without one pays the price list. Only people who may read price lists see it.

## Test it yourself
1. Start the staff ERP as today: no new page, no assistant, no chat; Customize fields go to review as before.
2. `staff open-kinds saveListView` refuses and asks for the ruling; `staff open-kinds --ruling "my yes, today" declareBookingSlot` refuses as well.
3. Customize, Add fields on the customer: "Own hourly rate", Money, always CAD; read who will see it. The rest is in EXT-FIELDS-1.md.
