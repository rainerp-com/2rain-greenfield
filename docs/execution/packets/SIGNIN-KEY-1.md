# SIGNIN-KEY-1 — The AI provider's key stays with one service, every call is counted against a company's limit, and the chat exists but is closed

Status: BUILT (joined by batch 265; its first full CI had one red, cured there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51507990495
Branch `packet/SIGNIN-KEY-1` from `packet/BATCH-263` 088454c48. Critical: migration 0279 (numbered at the join, BATCH-265). No role, permission, table grant, reader rung or dependency. EXECUTE on three new functions to `north_star_runtime`, on one to `north_star_activation_verifier`; what each may do is in the migration's header.

## Claims
1. **Closed as shipped.** The limit table and the chat's opening are empty and nothing but the installer writes them; `STAFF_ERP_CHAT` and `STAFF_ERP_ASSISTANT` are off when absent. Proved on the deployed ERP process, also when it holds a key: no panel, JSON refused, no call.
2. **The key reaches the ERP only.** `staff services` withholds `ANTHROPIC_*`, `OPENAI_*`, `*_API_KEY` and `NORTH_STAR_AGENT_KEY_FILE` from identity, worker, contact and scanner; every staff process drops them from its environment at start. Read from the running processes.
3. **A monthly limit per company**, counted in the database before each call at the most it can cost, corrected once to what it did cost. No limit or 0: no call. Reached: no call, in words. Two people at once cannot share the last of it. A lost or stopped answer keeps counting in full. The client library sends nothing twice.
4. **A change the assistant helped to write says so** to its author and in the text the reviewer signs, and it goes live once signed.
5. **The chat** asks before every change, also one that could be undone; reads and acts as the person through the same gateways as the pages; uses the calendar of the company it is in; has no AI employees; belongs to one sign-in and goes with it. JSON is let in on `/?assistant` only, with the page's token in a header.
6. **The chat has its own opening** (`staff assistant-chat`), apart from the limit: the ruling, the day of the company's written agreement and the role of who agreed. The database refuses a chat call without it. Only people who may already change the application see it; for others it is not there.

## Decisions
- "Per company" is per customer (tenant and environment), as the design says: the Builder works for no single legal company.
- 50 US dollars is the figure of the installer's command when none is named (the owner's answer Q6). It is not a default of the program.
- A month is a UTC month, counted in the month a call started. A model without a known price stops the start.
- The Builder's assistant now needs a limit too, so a server that had `STAFF_ERP_ASSISTANT=on` gets no answer until the installer sets one. That is the ruling "no limit set means no call at all".

## Review round 1 (REVISE at 642873ad5): what changed
- **B1.** The approval service builds the signed text through the same function as the review (`withAssistantNote`), from the stored mark, read through `staff_reviewed_change_assisted`. The test goes from the assistant's form to a second person's signature to live.
- **B2.** `platform.assistant_chat_openings`, append-only; the reservation refuses `chat` without it. The right to customize is asked in SQL as well.
- N2, N5, N7 and N8 done: a plain sentence for any other failure; Sign out asks about its own sign-in only; the operations page says what to do before going back a version; the ERP prints the provider's host at start.
- Missing controls added: B1, B2, who sees the chat, another company's limit, AI employees, the right to read.
- **Found by our own browser test:** the open panel lay over the account menu, so "Sign out" could not be pressed. Fixed (one style rule).

## For SIGNIN-PAGE-1 and the join
- "Describe a change" uses `assistant.draftingModel('change')` of `openStaffAssistant` (`apps/api/src/staff-assistant.ts`). It returns the type `staffFieldPreview` takes: call `await model(actor)` for each request with the signed-in person's trusted context, then use the result as the `DraftingModel`. Every call is counted as that person under its own purpose, which the table already allows. A call that is not allowed throws `AssistantSpendingStop`; its `message` is the sentence to show.
- The old `staffAssistantModel()` is gone. `STAFF_ERP_ASSISTANT=changes` is PAGE's: at the join its setting reader replaces `onOffSetting` for that one variable, and `openStaffAssistant` opens when either screen or the chat is on.
- A change drafted there is marked by `assistantHelped: true` in the `StaffPreviewBase` given to `draftStaffPreview`; the review text and the approval follow by themselves.
- Table counts and the schema snapshot are regenerated at the join; KINDS, CARE and YES bring a migration of the same number.
- **One architecture test is red here and will be at the join:** "CI assigns each executed-file artifact to one bounded download". Every existing shard is full, shards must be numbered without a gap, and shard 302 is the 33rd whose number ends in 2 (at most 32 a download). KINDS and PAGE add a shard 302 as well. The integrator repacks (`--repack` gives 299) or splits the download; the limit is not ours to change.

## Left, listed
- The mark is a hidden field of the form: a person who edits the page can leave it out, and a draft typed earlier with the same bytes keeps its row without a mark.
- When a right to read ends in the middle of a conversation, nothing more is read, but what was read stays in it and goes along with the next question. "New conversation" or signing out ends that.
- The real cost can pass the estimate (1.5 bytes a token), so the last call can go a little over the limit. A stopped chat answer counts up to about 0.50 dollars.
- Asking in the chat does not count as activity for the 30-minute idle rule; pages do.
- Withholding a setting is no isolation between processes of one account (HARDEN-1): run the ERP under its own account with a key file.
- With more than one ERP server a conversation needs sticky routing, as Tasks do. A sign-in ended elsewhere takes its conversation within a minute; until then every read, change and call is refused.
- An address in `ANTHROPIC_BASE_URL` receives the key and the words; only the operator can set it.

## Controls (`test/evidence/SIGNIN-KEY-1.expected-red.json`, 18)
All 18 run in the sandbox, each red for its declared reason and restored: `sk1-key-reaches-every-service`, `sk1-no-limit-means-open`, `sk1-two-calls-at-once`, `sk1-lost-answer-is-free`, `sk1-runtime-sets-the-limit`, `sk1-reviewer-not-told`, `sk1-chat-acts-without-a-press`, `sk1-chat-token-not-asked`, `sk1-chat-of-another-sign-in`, `sk1-chat-outlives-sign-out`, `sk1-chat-other-calendar`, `sk1-open-when-not-set`, `sk1-marked-change-never-live`, `sk1-chat-opened-by-a-limit`, `sk1-chat-for-everybody`, `sk1-limit-of-another-company`, `sk1-ai-employee-in-the-chat`, `sk1-chat-reads-without-a-right`. `expected-red validate`: 6,286 entries still name live text.

Four needed a second run after a correction in our tests or declarations, none in the product. One is worth knowing: `sk1-chat-of-another-sign-in` first survived, because the test's balancer sent the other sign-in to a server that never held the conversation; the test now asks the same server.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, en_US.utf8)
- **New PostgreSQL files, final code:** `staff-assistant-spending` 1, `staff-chat` 1, `staff-chat-deployed` 1, `staff-chat-browser` 1 (Chromium, the real panel): green. The first three were last run unchanged as the restored half of their controls. No real provider, key or network: a made-up model, and a stand-in on this machine for the deployed ERP.
- **Older PostgreSQL files:** 43 files, 65 tests, 64 green: all 29 `owner-clicks-*`, `tasks-survive-staff` and `staff-` `assistant-record`, `field-preview`, `review-requests`, `review-approval-change`, `sole-owner-approval`, `second-approver`, `worker-wake`, `signin`, `review-recovery`, `label-key-review`, `owner-activation`, `upgrade-settles`, `refund-publication`. Run from e6cc5038d on; after it the only product change is the one style rule of the panel. An earlier run of `staff-assistant-record`, on an overloaded machine, stopped at a 15 s click limit; it is green in this run.
- **Red, and not from here:** `owner-clicks-merge-customer` ("Document offers no INV-000001"): the same failure on the untouched base 088454c48. The list now names the customer and date before the number; the test expects the old label. For BATCH-263.
- **Unit and agent:** `staff-provider-key` 3, the other `staff-*` unit files, `ai-builder-parity`, `regen-shared` 20, `assistant-endpoint` 28: green.
- **Architecture:** the files this touches are green, except four that need a real Docker (`docker ps`) and the shard batch named above.
- `tsc`, the build's `tsc`, eslint and prettier on touched files, `regen-shared --check`: clean. The replay snapshot, generated again on the final migration, is unchanged.
- **Not verified:** full CI and hosted runners; the other `staff-*` PostgreSQL files and the full unit and architecture suites; the list prices against the provider's page; a real provider.

## Test it yourself
1. Start the ERP as today: nothing is new. Set `STAFF_ERP_CHAT=on` and a key: still no panel, because the company has no opening.
2. Run `staff assistant-chat` and `staff assistant-limit` as `docs/operations/staff-signin.md` says. Reload a page as the owner: "Assistant" is at the top. Ask it to rename a location: a card asks first; No changes nothing, Yes renames it.
3. Sign in as somebody without the Customize right: no "Assistant". Sign out and in again: the conversation is gone.
4. Or run it, no key needed (about 2 minutes each): `node --import tsx --test test/postgres/staff-chat-browser.test.ts`, after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`.
