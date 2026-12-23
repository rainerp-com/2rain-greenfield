Verdict: REVISE
b53e3945e44a795fc47a5ff9febc44a0ab5a00da

Round 1. Read only: code final 010f9dd5a, the fix f4dbd6f6f and af4257bb6 (one unused argument removed); the tip b53e3945e adds only the record. Against packet/BATCH-263 (088454c48). Nothing was run.

## Blocking

**B1 (medium, access). A crafted request drafts a change on a record type its author may not read, and the page answers with that type's names.**
`apps/api/src/staff-customize.ts`, `draft` (and the `draft` inside `draftFromRequest`): the only question asked of the change is `changeIsOpen`. `read.hidden` (the types this person may not read) is used for `targets` and for the model, never for what is posted.
The two signed-in forms that exist today hold the opposite rule. `staff-approval-draft.ts` takes only a move of a type the author can read ("a type the author may not read is not named to them", READ-RIGHT-1), and the Builder draws every choice from types the author can read. Neither `#draft`, nor `staff_propose_customization` (0055:363), nor `#prepareRequest` asks it again, so this page is where the wall is missing.
Scenario: Anna may change the application but her role cannot read Payroll runs. With the page on she posts, with her own cookie and form token, either `action=draft&kind=addField&entity=<payroll type>&field_1_label=X`, or `action=shareImport&change={"kind":"requireApproval","entity":"<payroll type>","action":"Release"}`. The second door takes any JSON although its form is not drawn here (`customize-screen.ts`, case `shareImport`). Both kinds are open today. The change is saved under her name, the answer shows the type's label, its move and who approves it, and she gets a valid "Send for review" token. The approver is not told that she cannot see the record.
It needs the author right, knowledge of an ID and later a second person's yes, so it is not high. It is still an access rule that both existing forms keep and this one drops, and the file's own sentence ("A type this author may not read is not named to them, here or to a model") is false.
Fix expected: before `draftStaffPreview` and before `draftByAi`, refuse a parsed change that names any ID in `read.hidden` at any depth (the walk in `withoutHidden` already does this), with one sentence that names nothing. Ask the same in `saved()`, so an older saved change on a type that became unreadable is neither opened nor sent from here.
Test: in `staff-customize-page.test.ts`, after the block that revokes `location_read`, post NEW_FIELD and a `shareImport` approval on that type. Expect the refusal, no new row in `customization_patches`, and no label in the answer. Add a control that removes the check.

## Not blocking

- N1. `renderCustomizeScreen` shows `error.message` of ANY error. In the demo that was harmless; here a signed-in person reads the database's own words (constraint, table and function names). It is also caught inside the page, so `ERP_PAGE_FAILED` is not written, although staff-signin.md says it is for a Customize step. For the signed-in service show only refusals of the service, a plain sentence otherwise, and log.
- N2. `shareImport` and `shareDraft` answer on this server although their form is absent. Refuse them when `service.review` is present and no reuse service is composed. That also closes the raw-JSON way to a `saveStaffRole` that skips the role form. I checked that way: delegation is asked under the lock and again in SQL, "all" and staff-management roles are refused, and the diff names renames and removals. So nobody gains a right by it.
- N3. A saved role opened under "Your changes" can be sent from here without the count of people who lose something, which the role form shows. Offer "open it in its own form" for `saveStaffRole`, as is already done for sets.
- N4. Repair turns send the compiler's refusal words back to the model. These can carry a role key or a permission name, which the note beside the box does not mention. Either filter them or add "and the reason a draft was refused" to the note and to staff-signin.md.
- N5. `byAssistant` still holds `saveStaffRole`; only the offered list drops it. Check the drafted kind against `describable`, not against `byAssistant`, so that the two cannot drift when the table arrives.
- N6. Every request asks `previewEligibility` once per record type of the whole application, also for a post that is refused. Correct, but measure it on a full company.
- N7. The record says IN PROGRESS: controls and older tests were still running when I read it. Claim 6 of the record is false until B1 is fixed.

## What I checked and found right

- Closed when absent: unset is off, unknown values stop the start, the page needs drafting, `changes` needs the page. Without the setting `pilot` passes `undefined`, as before. No migration, no grant, no table. The setting is in `WITHHELD`.
- Who reaches it: the person must hold the environment-wide author right in the same statement that reads the design; otherwise 403 and nothing is shown. Company and environment come from the signed-in request; every read carries them. `#context` refuses another company.
- Approve, activate, recover and roll back are absent from the object. Posted by hand they answer "not something this screen can do". The drafting service would refuse them too.
- Kinds: today's list is taken from the worker's own constant, `changeSet` is taken out, and no set can be made here. A closed kind is refused by form, by pasted JSON and from the model. A crafted set, a sharing choice and a report are refused. The worker still asks its own list. No kind the owner keeps closed (posting rules, tax, links, other access, calculations, automations) can be drafted.
- The person: all draft calls pass the actor, the type requires it, and the service accepts only this request's own person. A same-bytes draft of somebody else is refused.
- The send token binds company, environment, person, release, fence, access version and change. Another person's or an altered token is refused; a change of access makes it stale. Approval itself is untouched: Decisions, passkey, and the sole-owner rule in SQL.
- The assistant: offered kinds are limited in both stages, names only, no workflow text, provider errors hidden, access asked again after the answer, and it never sends.
- The demo: its service still has all four decisions. The 16 calls now record the chosen demo person, as the other calls already did.
- Older release and rollback: nothing is stored that an older release cannot read; switching off removes the page only.

## Controls

All six texts occur exactly once and each removes what it names. Remarks:
- `customize-no-approve-answers` declares the kill text `approve`, which almost any failure of that test contains. Give the assertion its own sentence.
- Missing, for claims about who may do what: (a) the page without the author right (remove the `if (!read) return null` answer); (b) another person's send token (take `person.principalId` out of the signature); (c) B1. The tests for (a) and (b) exist, so these are cheap.

## Join

- With SIGNIN-YES-1: only `.github/workflows/ci.yml` (shard lists). No shared switch.
- With SIGNIN-CARE-1: text conflicts in ci.yml, `package.json`, `staff-signin.md`, `reachability-producers.ts` and `staff-deployed-processes.ts`. Keep both sides everywhere; both names must stay in `WITHHELD`. `staff-main.ts` and `pilot` merge by themselves.
- With SIGNIN-KINDS-1 (unfinished): it moves `STAFF_REVIEWABLE` out of `customization-service.ts`, which this packet exports from there. Three things at the join: (1) `openReviewKinds` must read the table through its session-bound reader, not keep a second list; (2) `changeIsOpen` must use that lane's `everyKindOpened`, which also closes a button that starts a workflow (an automation). Today's `changeIsOpen` looks at the kind only, so it would save such a button once `addPopupActionRevision` is open (the worker would then refuse it); (3) sets stay closed here until its set check is reviewed.

## Not verified

Nothing was executed: the two PostgreSQL tests, the controls, the clicked journey, the time per request (N6), and the exact words a refused compile sends to a model (N4).
