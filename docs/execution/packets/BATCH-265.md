# BATCH-265 — the real sign-in: who may send which change, a signed yes in a workflow, housekeeping, the Customize page, the assistant's limit, and a customer's own rate; everything ships closed

Status: IN PROGRESS (all pieces joined, join review ACCEPT at 1e981ca94; the long gates are running)
CI tier: pending full
Branch `packet/BATCH-265` from `origin/packet/BATCH-264` `0c6c7c0b2`, merged again at `4203ad9ce`. Integrator lane: no new feature. Critical by content: permissions, four migrations with functions of the sign-in, one workflow file. No workflow dispatched, no PR, no model call.

## Merges, each its own commit
1. SIGNIN-YES-1 `87ad469e0`. 2. SIGNIN-KINDS-1 `867f54507` (accepted while 1 was being joined). 3. SIGNIN-CARE-1 `d2bbd966a`. 4. SIGNIN-PAGE-1 `b9cfb4fca`, with its lane's own reader of the KINDS table and its final record. 5. SIGNIN-KEY-1 `924441140`. 6. EXT-FIELDS-1 `2a549f7fb`. All joined: `1e981ca94`.

## Numbers
- **Migrations:** 0276 staff_workflow_decisions, 0277 staff_change_admissions, 0278 housekeeping_and_reversal_by_hand, 0279 assistant_spending (each 0272 in its lane); EXT-FIELDS-1 and PAGE bring none. No two of them, and none of 0272 to 0275, replace the same function; each restated one starts from its last text (0208, 0209, 0054, 0240). Next free: 0280. **Readers:** none taken; next free as in BATCH-264.
- **Shards:** 721 files in 311. 32 is the bound of one evidence download and 33 suites end in 1: that download is two, by the digit before it, as BATCH-264 did for 2; the bound and its test stand. **This changes `.github/workflows/ci.yml` after the join review.**
- Tables 337, CLASSIFIED 1917. The schema picture was made anew on 279 migrations (en_US.utf8).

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
- **EXT-FIELDS.** A quantity never comes back as money or in another unit; the check when a review is prepared has its test and control.
- **General rule (nothing stricter for a recorded change), each piece looked at:** YES, KINDS, CARE, PAGE and KEY change nothing in the compiler. EXT-FIELDS-1 makes it accept more; its refusal of a returned currency or unit is asked of the change being drafted, approved or prepared, never of a recorded one.

## Gates
@@GATES@@

## Controls for GitHub: the review's list of 143, and five more
`ci9-shard-estimate-table-drift` (its declared words were older than batch 258's two matrices; corrected), `evidence-download-unbounded` (it now joins the downloads of 3 and 4), `batch-264-charge-beside-rent-changes`, `hn-later-step-hides-the-way`, @@MORE@@
Red and restored here: @@CONTROLS@@

## Listed
- S1: the Decisions list shows 16 waiting steps in all; a limit per company before anybody opens the kind. S2: who started a run is asked for each waiting run before the cut to 64; only a cost, only once opened.
- What each piece's own record lists as open.

## Not verified
@@NOTVERIFIED@@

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
