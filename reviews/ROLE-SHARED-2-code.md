Verdict: ACCEPT
5a4981b2bbad4a2c175d33c71ab2e48b8578e8b8

Independent code read, 28 December: `git diff d11d42a25 5a4981b2b`, slices 1 to 4. Read, not run. **I found no way for somebody with the tick to write a field, a kind, a record or a company beyond the closed list, and no blocking fault.** Three things are owed before the join (below, "Owed"); none of them needs a new read.

## New grants, functions and the migration (0393, provisional), against the owner's yes
The yes of 26 December: a role may ADD customers and suppliers, off until a company turns it on.

| What | Who may run it | What it lets them do |
|---|---|---|
| `platform.role_shared_press(uuid,text,uuid,jsonb,jsonb)`, SECURITY DEFINER | EXECUTE to `north_star_runtime` | Replaces `role_party_press` (dropped). Writes nothing: refuses or lets through one write. Checks itself: the tick held by THIS person in THIS company, type and effect from the release, the closed list, the second lock, the merge lock and the row, "this company's alone". |
| `platform.role_shared_offer(uuid[],text,uuid)`, SECURITY DEFINER, STABLE | EXECUTE to `north_star_runtime` | NEW. Reads only. Answers in which of the companies asked this person holds the tick and may press, and which field ids the second lock takes away. Checks the tick itself; without it the answer is empty. |
| `role_press_list`, `shared_family`, `shared_of_one_company`, `shared_parent`, `role_press_never` (all `north_star_internal`) | nobody (revoked from PUBLIC, no grant) | Used by the two above. |
| dropped: `role_party_press`, `party_of_one_company`, `party_email_fields` | | No other caller is left. |

No table, no policy, no grant to another database role. **Not wider than the wall accepted in ROLE-SHARED-1.** The right a role gets is the one mark `adds_parties`, in one company, only beside `customers`, and in the real sign-in only after `rolePartiesAdd` is opened by name.
- *Two things the coordinator should know, both already in the accepted wall and said in the words of the tick:* it also CORRECTS name, contact text and address of a contact only this company uses, and "contact" there includes one that is a worker or a salesperson without a sign-in. The owner's sentence says "add customers and suppliers". Say it to the owner once, in the report.

## Blocking
None.

## Tried to break, and why it holds
- **Forged field, link, option.** A field not on the form is dropped where the submission is read (`formFieldIds`); sent as a link or straight to the gateway, `pressTickAllows` refuses every key it does not know (also "leave empty"); SQL refuses it again from the whole patch, before anything is filled in. Worker, Salesperson, inactive, no kind at all: refused in both.
- **Forged company.** `pressCompany` must be one the page offered now; the policy needs the mark in exactly that company; SQL asks a third time. The company is in the digest of the press.
- **Forged form, operation, record id.** Type and effect come from the operation in the release, in the gateway and in SQL, never from the caller. An address "added" to a contact another company uses is a correction and refused. A new record under an id that exists fails as before.
- **Another company's contact changed under its feet.** Same locks as 0378 (merge lock on every id of the family, then the row; writers of links hold it FOR SHARE). Four tables more are asked, and `intercompany_parties`; a test reads the schema for tables nobody thought of.
- **Side doors.** `issueTickPress` has two callers: Save of the form and Confirm of a Task. "+ new" of an order, ticked rows, import, assistant, API, workflow, linked steps and followers get an invocation without a company of a tick and stay refused; Merge asks archive and update rights the tick does not give. "Fill from file" is narrowed to the fields that stay and names no other.
- **"Is called the same already".** Matches are found over all records of the type, but each one is told only if this person's own read of THAT record shows the very field that matched; for a type of companies only in the company asked. A hidden one gives "none", not "one you cannot open".
- **Page and second lock.** The page takes the list minus what SQL answers (`never`), so it cannot offer what SQL refuses by meaning. Where they could differ (used elsewhere since), SQL wins and the sentence is the same for every reason.
- **Tick taken away while the form is open:** 403 before anything is read; at the press again, and in SQL under the policy lock. A resumed Task without the tick falls back to the ordinary press and is refused.
- **Two at once.** Double press: one key, and the check leaves out the record's own id. Two companies: the lock above.
- **Nobody else pays:** one policy decision from rights already read; the statement count of the owner's five pages is compared in a test.
- **RULE ZERO.** `tick-press.ts`, `same-name.ts` and the page files name no record type. Proved on Insurer, Underwriter with Branches, and Adjuster, made in Customize and never named by the code. "Ask for the same name" is an edit of any form's layout, for screen and drafter alike. The list of the tick is a rule on who may do what and stays contacts until question 1 is answered; no deployed process can pass another one (tested).
- **Tests and controls.** No test file is gone. `role-shared-parties` asks the new function the same questions, and more. `role-choices-role` moved the box from "never offered" to "waits for its own name", as the ruling says. All 27 controls: each text stands exactly once in its file and each test named exists; one was replaced by its successor (`adding-not-offered` by `adding-by-its-own-name`).

## Owed before the join (records and one line of a rule; no new read)
1. **The record is behind the code.** It says "BUILDING (slices 1 and 2 of 4 built)" and "slice 3 is next"; the commit holds 3 and 4. It does not name the three new controls, nor say which PostgreSQL files, controls or the walk by clicking (`owner-clicks-role-adds`) ran on this head, with counts. Without that I take none of them as run.
2. **A restriction does not hold against a tick** (`current-policy.ts` 781-786). `pressRows` leaves out the test for `excluded` that `liveRows` makes. Scene: Nora restricts "Update party" for the role Counter clerk ("Restrict an action for a role") and leaves the tick on; Priya still renames Ruben Oak, and SQL does not ask it either. *Why it does not block:* `narrowPermission` is in the list that is never opened in the real sign-in, and that is where such roles live, so only the local demo can make this pair today; the same gap stands on the base for `prepareMonth`. *Cure:* add `(!excluded || (row.role_key !== null && !excluded.includes(row.role_key)))` to `pressRows`, one test with a restricted role, form and Task. It must be in before `narrowPermission` is opened to anybody.
3. **The owner's two questions** are still open and built the narrow way; carry them to the report.

## Filed
- *A Task for two companies without their names.* Priya holds the tick in North and South and may not read companies: the form says so in a sentence, the Task (`taskForCompany`) shows "For which company?" with nothing to choose. If only one of the two has a name, the Task writes "For North Yard", and Confirm is refused, because `taskCompanyOf` counts two. Nothing wrong is written. Cure: carry only the named companies on into `taskCompanyOf`, and withhold the Task where there is none.
- `named` asks the right to read companies for the first id only; ask for the list.
- `readSameName` reads 20 and then leaves out what the person may not open: with 20 hidden ones before it, one they may open is not told, and the answer is "none". Say "not made" when 20 came back and none could be shown.
- "Ask for the same name" can be put on a form whose type has no archive action, on the form of a company, or of a part; there it asks nothing and says nothing. Do not offer it there.
- "+ new" of an order: a check that was not made is not said.
- A company that was closed gets, on a NEW contact, the sentence "another company uses it".

## Not read
The regenerated files (`ci.yml`, `package.json` lists, most of `schema.snapshot.json`; in it I read the functions and grants of this packet, the swap of the two `attest_booking_approval` rows is order only). The bodies of `test/unit/role-shared-tables` against each table it excuses (names checked, reasons not). The parts of `surface-runtime.ts`, `surface-composition.ts` and `component-registry.ts` this difference does not touch, but for the paths above. The bank and month half of 0378 (had its own read). `ledger_company_live`. Nothing was run: no test, no control, no page.
