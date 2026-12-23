# SIGNIN-BUILD-1 — full Customize, the assistant and scheduled work for a signed-in owner

Read at `origin/packet/BATCH-263` = `088454c48`. Read only: no test, database or build was run. **[I]** = inferred, not proved. Slices start from joined 263.
Short names: `cs` = `packages/postgres-provider/src/customization-service.ts`; `pilot` = `apps/api/src/pilot-composition-root.ts`; `demo` = `apps/api/src/composition-root.ts`; `main` = `apps/api/src/staff-main.ts`; `screen` = `apps/web/src/customize-screen.ts`; `app` = `apps/web/src/app-server.ts`.
Reserved: migrations 0282 to 0284. Owner page: `SIGNIN-PAGE-FOR-OWNER.md` (its question numbers are used here as Q1 to Q13).

## 1. What is missing

**Full Customize**
- The page is not served: `pilot` passes `null, undefined` for demo people and `customize` (:433-434); `app`:1861-1899 serves it only when given. The demo opens it at `demo`:182-191 and :605.
- 75 change kinds exist (`packages/customization/src/patch.ts`, `CUSTOMIZATION_PATCH_KINDS`, plus the 10 in `change-kinds/index.ts:33`), counted by script: 74 and `changeSet`. A signed-in review admits four (`cs`:551-564): `addField`, `changeSet`, `saveStaffRole`, `requireApproval`.
- A `changeSet` passes only if one of five form matchers rebuilds it (`cs`:4704-4718), so "admitted" means the ready forms' own shapes. Without storage only a role and a move's approval pass (`cs`:570, 4758-4760).
- Decisions are immediate in `screen` (:2283 approve, :2295 activate, :2313 recover, :2326 roll back). The signed-in drafting service refuses them (`cs`:1517, `CUSTOMIZE_DRAFTING_ONLY`), as it must.
- **16 draft calls in `screen` pass no person**: 908, 939, 958, 1027, 1643, 1660, 1676, 1701, 1728, 1774, 1826, 2047, 2058, 2069, 2111, 2121. They then use the server's identity (`cs`:6973). Harmless in the demo; wrong author, or refused, in the sign-in **[I]**.
- The form token needs nothing new: `writeHtml` adds it to every staff form (`app`:2978, `surface-runtime.ts:463`), checked at `app`:374.

**The assistant**
- Built, off: "Describe a new record with lines" (`main`:516-522, `staff-assistant.ts`). It fills a form, saved as `visualBuilder`, so nothing records that AI helped.
- "Describe a change": `cs`:2514 needs a `draftingModel`; `staff-drafting.ts:111-125` passes none. `draftByAi` (:147) has only test callers. `addField` is not in the AI list (`cs`:559).
- The chat: `createAssistantEndpoint` is built only in `demo`:255-295; `pilot` passes no `assistant`. It would also fail at the door: a POST that is not a form is refused (`app`:366-372) before `app`:1351.
- Demo-only parts to replace: loopback hosts (`demo`:272), fixed calendar (:270), key file (:271). `autoApproveReversible: true` (`assistant-endpoint.ts:337`) runs reversible work without asking. Conversations live in memory.
- No spending limit per company (USD 1.50 per conversation only, `assistant-endpoint.ts:43`). A key given to the supervisor reaches every service: `serviceEnvironment` filters database settings only (`staff-services.ts:173-185`).

**Scheduled work**
- The scheduler starts only in `demo`:296-310. The staff worker runs decisions, go-live, upgrades and two clean-ups (`main`:356-366, `staff-sweeps.ts:32-41`).
- So nobody runs `registerBookingDueWork`, `registerDiscussionInboxWork` or `registerScheduledReversalWork`. A due reversal never posts, and `0152:251` then refuses the close (`ledger.closeReversalDue`): **a real owner who once uses "Reverse on" cannot close that month [I: no other caller found; not run]**. This touches the owner's "closes its books".
- Daily work: complete store and rights (0143, 0162, 0245, 0255; `daily-items.ts:337-403`), no kind registered, no page, no host.
- Workflows: X42 S0 and S2 are merged; S1 (a yes inside a workflow), S3 (switch on per company), S4 (separate process), S5 (worker) are not built (`docs/design-notes/X42-RUNNER-ON.md:193-210`).

## 2. The switch design

One signed-in server serves one customer, so a deployment setting is out of a customer's reach. Two sorts:
1. **Which kinds may be reviewed: one table, empty.** `north_star_internal.staff_change_admissions (tenant, environment, change_kind, opened_at, ruling)`, forced row security, no grant to the runtime, identity or worker roles. Written only by a new installer command, `staff open-kinds`, naming the owner's ruling. Both the worker's TypeScript and the SQL read it, so there is one switch and two walls. Empty means exactly today's behaviour. The base list in SQL is what the forms emit now, read from the matchers **[I: `owner-clicks-*` must prove it complete]**: `addRecordType`, `addLineTable`, `addLink`, `addField`, `addDateTimeField`, `declareLifecycle`, `requireApproval`, `guardMove` (signature), `addDocumentField` (signature), `declareLineStock`, `declareItemFlow`, `declareJournalCostObject`, `declareStockCosts`, `declareDocumentGeneration`, `declareOpenItem`, `declareOpenItemApplication`, `declareOpenItemPosting`, `addTimeEntries`, `declareBookableResource`, `declareBookingSlot`, `limitBookingStates`, `addRatePlanVersion`, `bindRatePlan`, `saveStaffRole` (alone). Residual, not new: the worker's publishing login owns the schema and could write it.
2. **Which screens and loops exist: settings, default off,** read once at start, any unknown value stops the start: `STAFF_ERP_CUSTOMIZE`, `STAFF_ERP_ASSISTANT` (exists; gains `changes`), `STAFF_ERP_CHAT`, `STAFF_WORKER_HOUSEKEEPING` (list, default empty), `NORTH_STAR_DAILY_RUN` (exists). All join `WITHHELD` in `test/helpers/staff-deployed-processes.ts:30`.

A test asserts that no migration, starter or release writes the table, and that every setting is off when absent.

## 3. Refusals that must open, and how they stay shut

| Refusal | Where | Shut until the yes by |
| --- | --- | --- |
| Kind not on the review list | `cs`:551, asked at :4168 and :4670 | Empty table |
| Set not one of five forms | `cs`:4704-4718 | Generic replay runs only if every member's kind is in the table; else today's five |
| No-storage kinds | `cs`:570, :4759; SQL 0235:9, used in 0240:212 and :222 | New SQL clause, ORed, reads the table |
| Kinds **with** storage | **SQL does not look at the kind today**; the worker's code is the only wall | 0282 adds the wall; base list = the kinds the ready forms emit |
| AI drafts need a screen's fresh confirmation | `cs`:4168-4172 | Stays. `addField` joins the AI list only through the table |
| `CUSTOMIZE_DRAFTING_ONLY` | `cs`:1517 | Never opens |
| Workflow yes: `workflow_decide_approval` revoked | 0055:258, 0058:34, 0207:693 | Never re-granted; W2 adds another door that needs a passkey proof |
| Daily run outside the demo | `daily-items.ts:383-387` | Item 1 closed in writing, then Q10 |

Never through this table: `saveStaffRole` inside a set, `saveWorkflow`, and `saveLogicBlock` in any shape but the one COMPANY-RULES-1 slice 4 admits.

## 4. Slices

| Slice | What | Files | Critical |
| --- | --- | --- | --- |
| **S1** Kind list | 0282 (table, reader, new `staff_release_terms` from 0240:147); the worker, request and "Send for review" read it; `staff open-kinds`. Inside a set, `requireApproval` gets the owner-seat rule that 0240:221-225 applies only to a single change | `db/migrations/0282_*`, `cs`, `main`, schema snapshot | **Yes**: permission |
| **S2** Generic set check | For opened kinds: strip server-made IDs and posting `shape`, run `#admitChange` (`cs`:3771), record again, compare bytes. IDs are derived, so this should hold **[I]**; prove per kind first | `cs`, new `packages/customization/src/stored-set-replay.ts` | **Yes** |
| **S3** Customize page | New adapter: the drafting service as `CustomizeScreenService`; approve, activate, recover and roll back absent; "Send for review" uses the existing request; person required by type on every draft (fixes the 16); kinds not opened are not offered; one compile queue | new `apps/api/src/staff-customize.ts`, `staff-drafting.ts`, `pilot`, `main`, `screen`, `app` | Ordinary, one design read; the person fix gets a full review |
| **S4** Open in waves | No new right in code. Per kind: words on Decisions, an accepted and a refused case. Wave 1: rows 20, 21. Wave 2: 1 to 3, 5, 6, 11, 18, 22. Wave 3: 7 to 10, 12 to 14, 17 | tests, `change-title.ts`, wording files | Wave 3 **yes** |
| **S5** Several designs in one review | Repair and rebase STAFF-PUBLISH-SET-1 onto S1 to S3 | see section 6 | **Yes** |
| **A0** Key and spending | Provider key reaches the ERP only; monthly limit per customer, counted before each call; mark a change the assistant helped write | `staff-services.ts`, `staff-assistant.ts`, `main`; the counter needs a table (0284 or later) | **Yes** (table) |
| **A1** Describe a change | Pass `draftingModel`; result is a draft on the S3 page, sent only by the person | `staff-drafting.ts`, `staff-assistant.ts`, `staff-customize.ts`, `main` | One review |
| **A2** The chat | ERP host and the company's own calendar; always ask first; no AI employees or `employee-admin`; JSON POST admitted only on this route with the token in a header, as `app`:353-358 does for files; conversation ends on sign-out | `assistant-endpoint.ts`, `assistant-panel.ts`, `pilot`, `app`, `main` | **Yes**: writes, and records leave |
| **W1** Housekeeping | The three polls beside the two clean-ups, each named in the setting, each caught alone; first booking pass prints the backlog count and stops. 0283: a sweep scoped to one environment (0088:405 crosses all) | `staff-sweeps.ts`, `main`, `db/migrations/0283_*` | **Yes**: ledger, bookings |
| **W2** A yes in a workflow | X42 S1: `workflow` decision kind; proof used once; company and decider checked again at dispatch | next migration, `staff-decisions.ts`, `workflow-gateway.ts`, `workflow-execution.ts`, `pilot` | **Yes** |
| **W3** Separate process | X42 S4 = COMPANY-RULES-1 slice 3. Build once, there | that lane | **Yes** |
| **W4** Per company, then worker | X42 S3, then S5 | next migration, `workflow-worker.ts`, `main` | **Yes** |
| **W5** First daily job | A reminder list only. After item 1 and Q10 | `daily-items.ts`, `staff-services.ts`, `main` | **Yes** |

**Buildable now, with no new right in effect:** S1, S2, S3, A0, A1, A2, W1, W2. Merging leaves the table empty and the settings off. W1 with reversals named posts to the ledger, so it stays unnamed until Q9.
**Not now:** S4 rows are written only after Q1 to Q3; W4 and W5 after item 1 closes.

**Side by side:** (S1 then S2) · S3 · W1 · W2 · A0. Then A1 and S5 after S3; A2 after S3 and A0. Shared files: `main` (S1, S3, A0, A1, A2, W1: one line each, join in that order), `pilot` (S3, A2, W2), `app` (S3, A2, S5), `cs` (S1, S2, S5 **and COMPANY-RULES-1 slices 1, 2 and 4**: agree the order with that lane; S1 first, because slice 4 should use its table instead of a second list).
**Smallest useful order:** S1, S3, wave 1 of S4. That alone gives an owner the pages, lists and reports. W1 beside it repairs the month close.

## 5. ADR-0073 sign-in item 1: what it still needs

The scheduler may leave the demo only when item 1 is closed (ADR-0073:41-43, :320-326, :368-372). ADR-0081:235-237 closes the two findings together, shown with the real runtime and worker roles.
1. **Release approval and verification forged by the runtime** (`current-plan-archive.md:32`): closed in a signed-in store (0055, 0058, 0207:680-719; checked at start in `staff-protocol.ts:45-82`). Needs only the proof run and the record.
2. **Workflow approval forged** (:31): shut, not solved. A run that asks for approval waits for ever. Needs W2.
3. **Who connected an account** (:29): not this gate; it belongs to sending (track D).
Then the orchestrator closes item 1 in writing and amends both ADRs. The daily host trusts a setting and cannot check that it is true, so it is set only after that. Also blank: owner and deputy in `docs/operations/engine-patch-policy.md:22` (Q12). W1 does not start the scheduler, but add one line to ADR-0073 saying so.

## 6. Existing work to use

- **STAFF-PUBLISH-SET-1** (`0fad12c42`, unmerged, base 251L, 30 files): verdict REVISE. Open: going back to an earlier version leaves the set approvable; `matchesStaffDesign` copies the worker's list and misses booked records and price rules (use S2's one check); `designKey` lacks stable names (money). Its files overlap S1 to S3.
- **AI-IMPORT-S1** (unmerged): file import for a signed-in person; edits `pilot` and `app`. Not needed here; expect a join conflict.
- **BUILDER-REVIEWABLE-1**: no branch or packet found, only a line in the batch notes (totals and service due cannot be sent). S1 replaces it.
- **BUILDER-EXISTING-1**, **AI-NEW-RECORD-1**: in 263. **COMPANY-RULES-1**: design only so far; its slices 3 and 4 are W3 and a user of S1.

## 7. Tests on the real sign-in server

Built on `test/helpers/staff-browser-fixture.ts` (`createPilotApplication`, identity, worker), `staff-deployed-processes.ts` and `staff-worker-process.ts`. New files, each with a control:
- `staff-open-kinds`: table empty, each of the 75 kinds is offered to code and to SQL, and the answer equals today's. Control: drop the SQL clause. A runtime, identity or signed-in caller cannot write the table. Kind closed after signing: does not go live.
- `staff-open-sets`: per opened kind, sent, approved by a second person, live; one byte changed is refused; a role in a set is refused; loosening an approval inside a set without the owner seat is refused. Same with the sole owner.
- `owner-clicks-customize`: a blank company, a list view and a report by clicking; author is the person for all 16 calls (control: remove one `actor`); no Approve or Activate on the page; second company's bytes unchanged.
- `staff-describe-change`: fake model; what is sent holds no record value (a planted value must not appear); limit reached: no call.
- `staff-chat`: other origin, missing token and missing right refused; no write without a press; signed out: conversation gone.
- `staff-housekeeping`: approved journal, date passes, exact mirror once, month closes (control: leave the name out, the close is refused); another environment's booking untouched; a failing poll never stalls go-live.
- `staff-workflow-decision`: no proof, used proof, wrong company, right lost before dispatch: each refused by name.
Keep green: `staff-field-preview`, `staff-review-requests`, `staff-review-approval-change`, `staff-sole-owner-approval`, `staff-second-approver`, `staff-worker-wake`, all `owner-clicks-*`, `ai-builder-parity`.

## 8. Not proved

Run nothing on trust: derived IDs replay equal bytes for every kind (S2); Decisions has words for all 75 kinds; compile time of a large set on the ERP's queue; that no other path posts a due reversal; that a draft without a person is refused rather than misattributed.

## The owner's answers (2026-12-23), they settle Q1 to Q13
Yes, exactly as the design advises: Q1 looks and reports; Q2 everyday parts; Q3 money, stock and booking parts, EACH only after its own full review, a sole owner may approve alone; Q5 the assistant drafts all OPEN changes (never approves); Q6 a monthly limit per company, 50 US dollars until the owner names another figure; Q7 the chat for one company that agreed in writing, asking before every change; Q8 clear expired reservations and fill inboxes; Q9 an approved journal reverses on its date, only the exact opposite; Q11 one locked-down account for rules; Q13 going back a version, built last.
Stay CLOSED: Q4 (own posting rules, tax, customer links, the rest of access, other calculations, automations) and Q10 (daily robot work).
The code still SHIPS closed: empty table, settings off when absent; a server is opened only by the installer command that names this ruling. So your tests cover both: closed = today, opened by the command = works, and a kind of Q4 can not be opened even by the command.
