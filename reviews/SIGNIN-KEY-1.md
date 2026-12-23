Verdict: REVISE
642873ad55a350bded70fc26ce502225818f17db

Round 1, by reading only. Code final 2d00696a9; the tip adds twelve controls and two sharper tests. No record in the
branch yet. Base: packet/BATCH-263 (088454c48).

**In short.** The key stays with the ERP, the limit is counted first and safely, and the chat waits for a press before every
change. Two things block: a change the assistant helped to write can be signed but can never go live, and the
chat that sends records out opens with a bare setting, without the company's agreement being asked for or recorded.

## Blocking

**B1 (high, the feature breaks at the signature). A marked change is refused after the reviewer signs.**
- `customization-service.ts:4817-4820` puts "The assistant helped to write this change..." in front of the text the reviewer reads, and
  stores that as `reviewed_diff` with its own digest.
- `release-approval-service.ts:287-301` (not changed here) builds the text again from the two releases when the signature is
  applied, without that sentence, and demands exact equality: `REVIEWED_DIFF_MISMATCH`.
- Failing scenario: the owner uses "Describe a new record", saves, sends for review. A second person reads it and signs with the
  passkey. The page says "Confirmed". The staff worker is refused on every pass until the proof expires. Signing
  again gives the same. The same change typed by hand goes live.
- The new test stops when the review is prepared, so it does not see this.
- Fix expected: one helper adds the sentence in both places, and the approval service reads the stored mark
  (`customization_patches.assistant_helped` of the target release) itself, never from the caller.
- Test that would catch it: the marked change of step 8 signed by another person, applied by the verifier, and live. Control: leave
  the sentence out in the approval service; it must be red with `REVIEWED_DIFF_MISMATCH`.

**B2 (medium, records leave without a recorded agreement). The chat has no opening of its own.**
- The owner's answer 7: only ONE company that agreed in writing. His rule for all of it: a server is opened by the installer
  command that names the ruling.
- Here the chat needs `STAFF_ERP_CHAT=on` and any monthly limit. The limit is the one that also opens "Describe a new
  record", which sends no record. Its ruling says what may be spent, not that records may leave.
- Failing scenario: company B has the Builder's assistant and a 50 dollar limit. Its settings are copied from company A, with
  `STAFF_ERP_CHAT=on`. From then on every signed-in person of B can send customers, prices and stock to the provider. Nothing
  refuses it, and nothing stored says who agreed or when. The only guard is a sentence in `docs/operations/staff-signin.md`.
- Fix expected: the installer opens the chat apart from the limit, naming the ruling and the written agreement, kept append-only
  like the limits. `assistant_spending_reserve` already receives the purpose: it must refuse `chat` when that opening is absent
  or closed, in words the panel shows. The setting stays as the second switch.
- Test and control: setting on, limit set, no opening: no call. Opened: works. Closed again: no call. Another environment stays closed.

## Checked, and in order
- **Key.** `serviceEnvironment` withholds every provider setting from all services but the ERP; each process drops them at
  start. The unit test starts the real services. The key is scrubbed from provider errors and is in no table, page or log line. A run's
  model error is shown as "the model call failed".
- **Limit.** Counted in SQL under one lock per company environment, read committed, before the call, at the most it can cost.
  No library retries. A lost answer keeps counting in full; settled once; a call belongs to the month it started in (UTC).
  US dollars only; a model without a known price stops the start. No limit, 0, or signed out: no call.
- **Company A and B.** Limit, spend and settling are bound to tenant and environment. No runtime login can read either table.
- **Chat.** Reads and acts through the same gateways as the pages, as the person, so hidden types, fields and costs stay hidden.
  The press is bound to plan, digest, conversation, person and sign-in. Text in a record can at most lead to a plan the person sees first.
- **Door.** JSON is let in on `/?assistant` only, with the token in the header, own origin and own host. No AI employees, no handover to drafting.
- **Sign-out.** The conversation goes at Sign out; elsewhere within a minute, and until then every read, write and call asks the
  sign-in again. The minute check does not keep a sign-in alive.
- **Said to the person.** The panel says that their words and the records it reads go to the provider.
- **Closed.** Settings absent: no panel, POST refused, also with a key. Nothing writes the limit table. The demo keeps its key
  file, its calendar and its own rule for changes that can be undone.
- **Database.** No table, role or policy grant; EXECUTE on two functions to the runtime only, named in the migration.

## Not blocking
- N1. The mark is a hidden form field. A person can leave it out, and an identical draft saved earlier keeps its old mark. Say so in the
  record, or seal the mark into the preview token.
- N2. Any other failure in a chat turn is shown with its raw message (`assistant-endpoint.ts`, `type: 'error'`); for signed-in people use a plain sentence.
- N3. When a right to read ends during a conversation, what was read before stays in it and is sent again with the next question.
- N4. Every signed-in person of an opened company gets the chat. Intended? Say it in the record and to the owner.
- N5. Sign out waits while every held conversation is asked about, one by one (up to 200). Ask only about the one that ended.
- N6. Actual cost may pass the estimate; then the last call can go a little over the limit. The estimate is careful (1.5 bytes a token). Name it.
- N7. After going back to an older version, "Describe a new record" runs uncounted if its setting is on, and all services get the key again. Put it
  in the operations page: first set `STAFF_ERP_ASSISTANT` off.
- N8. `ANTHROPIC_BASE_URL` can send key and records to any address. Only the operator can set it; let the ERP print the host at start.

## Controls
Twelve; each original text stands in its file exactly once, each kill is named, and each removes what it says.
- `sk1-runtime-sets-the-limit`: genuine, but its red comes from the row rule, not from a write that succeeded; the text "permission denied"
  is the pattern of the test itself.
- Missing: another company's environment stays closed and its spend is not counted (a comment in step 3 says so, nothing asserts it);
  the right to read; no AI employees; B1 and B2.

## Joining
- With PAGE (a4414af7c): `ci.yml`, `pilot-composition-root.ts`, `staff-main.ts`, `component-registry.ts`, `staff-signin.md`, `package.json`,
  `reachability-producers.ts`, `staff-browser-fixture.ts`, `staff-deployed-processes.ts`. Take care by hand:
  - PAGE's "Describe a change" takes `assistantModel` without a person and builds it with the old `staffAssistantModel()`. It must use this packet's
    counted model with the person; otherwise its calls pass the limit.
  - It needs its own purpose; the table allows only `newRecord` and `chat`. The stop must show in its words.
  - PAGE's `STAFF_ERP_ASSISTANT` also knows `changes`; `onOffSetting` here refuses it.
  - Changes drafted there carry no "assistant helped" mark yet.
- With YES (d957ed64c): `ci.yml`, `tenant-completeness.manifest.json` (add up the table counts).
- With CARE (21066919d): `ci.yml`, `staff-signin.md`, `package.json`, `reachability-producers.ts`, `staff-deployed-processes.ts`.
- With KINDS (ba2ef8b55): no text conflict.
- All four of YES, CARE, KINDS and KEY bring a migration 0272. This one has 0284; regenerate the snapshot.

## Not verified
Nothing was run: no test, database, control, browser or provider. No test clicks the panel in a browser on a signed-in page; the
script is allowed there by its hash, by reading. The list prices were not compared with the provider's page. The B1 refusal
was followed in the code, not seen.
