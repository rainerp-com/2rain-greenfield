FIX LANE FIELD-ID-CHOICE-1. Continue branch packet/FIELD-ID-CHOICE-1 from its current tip (git fetch origin; git switch packet/FIELD-ID-CHOICE-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/FIELD-ID-CHOICE-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS (they win over the review and over older briefs):
- F3: the automatic number stays. It replaces item 6 of STORAGE-RETIRE-2-fix.md ('no automatic <slug>_2'), which was written before this packet. Say so in the record under Decisions.
- F1: one shared normaliser with the materializer, no second spelling table. Besides the review's tests, a table test over EVERY compiled storage type against what PostgreSQL's format_type returns for it, so that no type can differ by spelling again; a control that drops the normaliser.
- F2 fields: an existing numbered column of the same type is taken (same identity, like the unnumbered case), so a lapse and a redraft give the same number, a replay after prepare returns reused, and a second company shares it. Record types: choose the first number whose table either does not exist or has no column of another type than the candidate's, compiled under that number; if that needs more than one compile per draft in the ordinary case, record the limit instead with its arithmetic, and keep the plain sentence for the exhausted case.
- F4: one plain refusal in the shared draft function, naming the label and saying what to do (choose another name, or make the change in two steps), before any other sentence can be shown; priced-record.ts uses the key. Test it for a line table, a link, a document set and a shared record type.
- Also test through the staff path: the ordinary purchase and sale document sets drafted again after a lapse get NO number anywhere.
- No PR and no workflow dispatch, whatever the review's last line says.
- Do not merge newer batch heads; the batch-250 integrator does that.

===== REVIEW =====
REVISE dc3e3f79c

FIELD-ID-CHOICE-1, Critical review (independent; I did not write it).
Read-only: `git show` / `git diff` / `git grep` in `~/2rain-fix242`. Nothing was run: no tests, no container, no pnpm.
Scope read: `52a18c5ea..b1077cd5e` (22 files), the record, the brief, the controls manifest, the three new test files. No pull request exists for the branch, so there is no CI evidence either (the record says the same).

## Short version

The idea is sound and it fails closed: I found no way for it to write one company's data into another's, or to retype, drop or rename a column that holds records. But the check that decides "same type or another type" compares two different spellings of the same type, so every text column looks like "another type". The rule therefore fires in the ordinary same-shape case too, which is the case the brief says must keep its identity. That is one small fix plus tests that would have caught it. Two further things need a decision before it lands: numbers are used up by ordinary lapses, and the automatic numbering is what ruling 6 said not to build.

## Findings, worst first

### F1 (must fix) Text columns always look like "another type"

- `packages/postgres-provider/src/label-key-choice.ts:54` reads the type with `format_type(...)`, which PostgreSQL spells `character varying(240)`.
- The compiled plan spells it `varchar(240)` (`packages/compiler/src/storage.ts:3607`, used at `:3822`).
- `packages/customization/src/label-key.ts:131` (fields) and `:162` (record types) compare the two strings as they are. The materializer never does that: it goes through `catalogType()` (`module-storage-materializer.ts:6801`, used at `:1889`).
- Both spellings are pinned by tests: the compiled plan as `varchar(240)` (`test/unit/customization.test.ts:1120`), the catalog as `character varying(240)` (`test/postgres/staff-same-label-other-type.test.ts:187`).

Concrete failures (all traced in code, none run):

1. **Same text field after a lapse.** "Notes" (text) is prepared for review, the review lapses, the author sends the same field again. The column exists, the live release does not hold it, `'character varying(240)' !== 'varchar(240)'`, so it is stored as `notes_2` and gets a second column. Rule 6 of the brief ("an abandoned item of the same shape keeps its identity") is broken for the most common field type.
2. **Two companies, same text field.** Company B has "Notes" (text) live on the shared Item record. Company A adds "Notes" (text). `held` only looks at A's own release (`label-key.ts:120`), so A gets `notes_2`, the next company `notes_3`, and the 99th company is told `"Notes" has been used too many times with other types` (`customization-service.ts` `#draft`, the `exhausted` branch). Before this packet they all shared one column.
3. **Any record type.** A record type's first field is text, so line 162 is true for every record type whose table already exists and is not in this company's live release. The second company to create "Vehicle" with the same fields gets `vehicle_2`. If the same change also carries lines, links or anything else addressed to the record type, those members still point at the label's identity (`apps/web/src/customize-screen.ts:3043`, `apply/priced-record.ts:151`, every generated document set in `linked-document-draft.ts`), so the second compile refuses a change that goes live today. This is a regression for the document sets an owner needs for a purchase or a sale.
4. **Rollback, then add again (inferred).** A company has "Notes" (text) live with values, rolls back to before it, and adds "Notes" (text) again. Before, by my reading: the same identity, so the same column and its values. Now: `notes_2`, an empty column; the old values stay in the old column and no screen shows them. I did not trace the rollback path itself.

Why the tests did not see it:
- `same-shape-keeps-identity` and its unit test use only `numeric(18,2)` on a hand-written map (`test/unit/label-key.test.ts:259`).
- The same-shape case on the staff path is a choice field, stored as `text`, the one type both spellings agree on.
- In `field-id-choice-shared.test.ts` the abandoned Vehicle has a text "Name", so the record type would be keyed even if "Plate" had not changed: the test cannot tell the rule from the bug.
- Line 162 has no control at all.

Smallest fix: normalise once, in `label-key-choice.ts`, with the materializer's own `catalogType()` (export it; do not write a second copy). Add: a same-shape **text** field through the staff path after a lapse (key stays absent, one column); a same-shape record type against the real catalog (stays unkeyed); a second company adding a same-shape text field (unkeyed, shares); a control on line 162.

### F2 (must fix or rule on) A number is used up by every lapse, and a same-shape numbered column is never shared

`label-key.ts:141` and `:172` skip **any** existing numbered column or table, also one of exactly the candidate's shape.

- "Amount" (number) is stored as `amount_2`, prepared, and the review lapses. The author sends it again unchanged: `amount` is still text, `amount_2` now exists, so the new draft is `amount_3`. Each lapse or withdrawal leaves one more column on a table every company shares.
- Company A has `amount_2` (number) live. Company C wants "Amount" as a number too: it gets `amount_3`. At most 98 companies can ever hold the second type of a label on a shared record type; one company can use up the numbers for all (draft, prepare, withdraw, 98 times), after which every company is refused for that label.
- Replay: the staff test replays the draft **before** the storage is prepared (`staff-same-label-other-type.test.ts`, the `replay` lines). After the worker has prepared `amount_2`, the same request again is not `reused`: it stores a new patch with `amount_3`. The record's "decided once, replay stores the same bytes" holds only until prepare.

Smallest fix, for fields: when trying a number, accept an existing column whose type equals the candidate's (the same test the unkeyed identity gets), and skip only those of another type. The materializer then decides, as it does for any shared identity. Add a test: lapse of `amount_2`, send again, still `amount_2`; replay after prepare is `reused`. For record types it is not that small: a numbered table's columns have other physical names, so the candidate must be compiled under each number to compare. Either do that, or keep "skip any existing table" for record types and write the 98-shape limit in the record as a ruling.

### F3 (coordinator decision) This is the automatic `<slug>_2` that ruling 6 excluded

The STORAGE-RETIRE-2 fix brief (`lane-briefs/STORAGE-RETIRE-2-fix.md`, item 6) approved the key "with the reviewer's conditions (no key = today's ID byte for byte; explicit, validated, fixed once released; both builders can set it; no automatic <slug>_2)". The lane brief for this packet asks for the rule as built, so the lane followed its brief. The two documents disagree; I am not passing that silently. My reasons then were the ones F2 shows now: the choice is the same for every company, so companies meet on the same numbers, and which number comes back says something about others (F5). If the automatic rule stays, F2's fix is what makes it tolerable. Also not built: neither builder (form, in-app AI) can set a key; the schema text tells the AI to leave it out (`record-members.ts`, `labelKey.describe`).

### F4 (must fix, small) A keyed record type breaks members that name it by label

Even after F1, when a record type is rightly keyed:
- The form and the document-set builders compute the record type's ID from its label for the other members of the same change (`customize-screen.ts:3043`; `linked-document-draft.ts:452, 793, 874, 1042, 1372, 1601, 1727, 1794`; `customer-credit-refund.ts:331`). After keying, those members address a record type that is not there.
- `apply/priced-record.ts:151` ignores `patch.key` outright: a priced record type with a key builds its line table and price rule on the unkeyed ID.
- `record-type-reuse.ts:98-99, 286, 803` find "the existing record type" by label; a live `vehicle_2` is looked for as `custom_vehicle`.

The same holds for a keyed **field**: a later member of the same change that names it by its label's ID (a list column, a rule, a posting line) no longer finds it.

I did not find any of these attaching to a wrong record (the unkeyed ID is not live for that company, so there is nothing to find). The result is a refusal, but its wording comes from whichever member fails first. Example read in code: "Vehicle" with lines from the form, keyed to `vehicle_2`; the line table member still names `custom_vehicle`, and the owner reads "Choose a tenant record type for this line table." (`apply/line-table.ts:52-56`), which says nothing true about what happened. The record lists sets and sharing as a follow-up and says "refused loudly"; loud, yes, plain, no. Other members' sentences were not read. Smallest fix: in `#draft`, when a record type would be keyed and the change has other members, refuse with one plain sentence instead of compiling again; make `priced-record.ts:151` use `patch.key`.

### F5 (accept, state it) What the catalog read tells a company about others

- It reads only names and types of columns of tables the change itself names, in one query, on the company's own runtime login. Bounded: at most 1 + 98 table names per added record type, 100 members per change.
- What comes back to the author: the number chosen, and the "used too many times" sentence. `amount_3` instead of `amount_2` says someone, somewhere, staged `amount_2`. No label, value, company or count beyond that. With F1 unfixed it says more: `notes_7` means six companies have a "Notes" field. After F1 and F2 this is the same order of leak as today's refusal ("another label"), which already reveals that the name is taken.
- Not read: partitioned tables (`relkind = 'r'` only, `label-key-choice.ts:61`). A label on such a table falls back to today's refusal. Fine, but say so in the record.

### F6 (tests) Claims with no proof

- Record type keying never passes through `#draft`, stored bytes, the staff path or approval: the shared test calls the rule function directly and stages `custom_vehicle_2` by hand. The record admits this; the brief asked for it.
- The race (catalog read at draft, storage prepared later) and "two companies choose the same number" have no test.
- Upgrade and undo with a keyed change: unit only (`label-key.test.ts:185`), never on PostgreSQL.
- `catalog-read-decides-across-companies` proves the query matters; no control proves the comparison at line 162.

## Answers to the six questions

1. **Attach to storage that held records, or strand a live field?** No path found that writes into another company's rows, or changes a column or table that exists: the rule only picks names that do not exist when it reads, and a live field of the same company is never keyed (`label-key.ts:120`, with a control). One thing to be plain about: an identity of the **same type** has always been attached to the existing column, also one that held this company's values before a rollback. That is today's behaviour, the packet adds no new case of it, and F2's fix would extend the same rule to numbered columns. A member sent **with** a key skips the catalog read altogether (`label-key.ts`, the `member.key === undefined` tests): the key is only checked for its form, and the materializer decides at prepare as for any identity. The race: the read is unlocked and can be stale by the time storage is prepared. If another company has since staged the same number with another type, prepare refuses (`INERT_STORAGE_CONFLICT` or `LIVE_SET_SHAPE_CONFLICT`, shown to staff as `STORAGE_REFUSED`); sending the unkeyed change again reads the catalog again and takes the next number. If both chose the same number with the same type, they share the column like any same-named field today, rows separated by company. This is inferred from the materializer as I reviewed it at `4dcb3e015`; it is untested here. Stranding: with F1, case 4 above leaves a rolled-back text field's values in a column no screen reads.
2. **Key in the stored bytes?** Yes. The second `prepare` in `#draft` records the keyed change; the payload and its digest are made from it, the staff test reads `key: 'amount_2'` back from the stored patch. The worker, replay, upgrade and undo read stored patches and never run the rule (it is only in `#draft`). A change without a key: the field is optional and absent from the canonical bytes; the unit test compares bytes. `addField` was already a strict object, so old stored patches still parse. Caveat: F2's replay after prepare.
3. **Leak and bound:** F5.
4. **Every drafting path:** the three callers of `#draft` (`customization-service.ts:2504` in-app AI guided choices, `:2961` API and form, `:3043` staff preview) are the only ones, and the rule sits inside it after sharing choices are resolved, so they all meet it. A caller that sends its own key is not checked against the catalog (answer 1). Document sets, publish sets with more than the one member, and sharing: F4. Date-time, address and file fields, lines, links and choice options carry their own IDs and are not covered: they get today's refusal. Upgrades replay stored bytes. Imports: I found no import path that drafts fields outside `#draft`; not exhaustively read.
5. **Things found by label or identity:** stored references (filters, views, reports, posting rules, approval limits) hold IDs as far as I know from earlier packets (posting lines are pinned to the field ID, `compiler/src/document-posting-admission.ts:602`; the others not re-read here), and a keyed field's option IDs and list column follow its key (`apply/field.ts:187-192`, `apply/choice.ts:67`). Two live fields with one label on a record are still refused (control `live-label-still-refused`), so a lookup by label finds one field. The wrong-or-missing cases are the builders in F4. Not read line by line: import mapping and the AI's by-name references.
6. **Tests, controls, STORAGE-RETIRE-2:** the eight controls each change the line they name, but miss F1 and line 162 (see F1, F6). STORAGE-RETIRE-2's rules are untouched in code: the packet changes no materializer line, only moves three test tags. In effect, F1 and F2 feed the shared tables many more abandoned columns than that packet assumed.

## To land

1. F1 fix with its four tests and the control.
2. F2 fix, or an explicit ruling that numbers may be used up.
3. F3: coordinator ruling recorded in the packet record.
4. F4: one plain refusal, and `priced-record.ts:151`.
5. Record: add the partitioned-table limit and the untested race.
6. Open the pull request. I found none under `arpabove/arp` for this head, and the record lists full CI as not verified.

Only inferred, not shown by a test or by reading every line: F1 itself is by reading (two pinned spellings and a raw comparison; nothing was run); F1 case 4; the race outcome in answer 1; refusal wording in F4 beyond the line-table example; that filters, views, reports and approval limits hold IDs; that no import path bypasses `#draft`; undo of a keyed change on PostgreSQL.
