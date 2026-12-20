FIX LANE BATCH-249C. Continue branch packet/BATCH-249C from its current tip (git fetch origin; git switch packet/BATCH-249C; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/BATCH-249C.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (they win over the review where they differ):
- Work on packet/BATCH-249C only, from 69817e726. The integrator of packet/BATCH-249 already merged 4b0e8807d; your fixes are merged there afterwards, so keep them small, add commits only, and do not renumber migrations or move shards. Do not port batch 248's staff inflow expectations here; say in the record that those two files are judged on BATCH-249.
- R1: do the reviewer's one-line fix with a unit case, and prove it end to end: end the rule in the form, add one again with the SAME steps, the next step posts. Land it only in one commit with R3 or after it.
- R3: take the SMALLEST fix now. A rule over an existing one (in force or ended) whose post step or reverse step differs is refused, in the apply function itself (so every writer meets it: the form, the API and an AI proposal), and the form says it in one plain sentence before anything is sent. Changing accounts, amounts, dates or dimensions stays allowed. Check every road round it: End then add again; removing the type's rule in a draft and adding another in the same draft; renaming or removing the step or state the rule names. Each is refused, or proved to keep a posted record frozen with a PostgreSQL test. A control for each claim.
- The fuller fix (the freeze asks posting_rule_holds for every rule the record was ever posted under, so that an owner may change the steps) is a LATER packet, POSTING-RULE-STEPS-1. List it under Filed with what it needs. Do not build it.
- R2: the second ticket as the reviewer describes, as a second declared kill of prs2-freeze-reads-rules.
- Not blocking, but do it if it is one sentence: when a rule was ended, the form says that steps taken meanwhile posted nothing and are not posted later.
Line 3 of the record must contain 'review fixes done' exactly as written above. Commit and push after every step. git diff --check origin/main HEAD must be clean.

===== REVIEW =====
VERDICT: REVISE 69817e726

Critical review of `origin/packet/BATCH-249C` at 69817e726 (POSTING-RULES-3 fe18d23aa + the `posting_rule_holds` ruling + INTERCOMPANY-REVERSAL-ASSET-1 f7c411bc4).
Everything below is **by reading, not run**: `git show / diff / grep` in `~/2rain-fix242` and text counts over a `git archive` of the SHA in my scratchpad. No test, migration, control or hosted run was executed.

Three small things to fix. R1 is a real defect of the new form. R2 is a proof that was turned around. R3 is the one that can leave a record and the books disagreeing: the new form makes it an ordinary owner action, and R1's fix must not land without it. The money core (the kernel, `posting_rule_holds`, migrations 0210-0212, the join with the intercompany packet) is accepted as it stands; the fixes can go on `packet/BATCH-249` as follow-up commits, because that branch already holds this code (see section 5).

---

## Must fix

### R1 (Medium, production defect) — after "End the posting rule", the form can never make a rule for that record type again

- `packages/customization/src/targets.ts:2072-2074`: `hasRule` is true only for a rule that is **not** ended (`r.retired !== true`).
- `apps/web/src/customize-posting-rule.ts:241`: the form sends `replace: true` only when `t.hasRule`.
- `packages/customization/src/apply/posting-rule.ts:61-65`: `existing` is found **including an ended rule** (`rules.find(r => r.sourceTypeId === entity)`), and without `replace` the draft is refused: "This type already has a posting rule: replace it or end it first."
- `apply/posting-rule.ts:127-135` and `customize-posting-rule.ts:81-84`: the End form is not shown (no rule in force) and `endPostingRule` would answer "no posting rule in force to end".

Scenario: the owner ends Deposit's rule in March (for example to change the accounts), and in April fills "When Deposit posts to the books" again. The screen answers "This type already has a posting rule: replace it or end it first." There is nothing to replace or end on the screen. Meanwhile every Forfeit succeeds and posts nothing (`0210:431`, status `ended`), so kept deposits stay out of the books with no way back through the form. Only the assistant could do it, and only if it guesses `replace: true` (its target also says `hasRule: false`).
No test I read covers add-after-end: `posting-rule-step.test.ts:813` ends one type and replaces a *different* one; `test/unit/posting-rule.test.ts:859` replaces and ends but never adds after the end; `test/unit/customize-posting-rule.test.ts:147` covers only a type with a rule in force. The assistant's guidance text (`ai-draft-kinds.ts:374`) I read only in part, so what it would send is my inference from `hasRule: false`.

Smallest fix (one line, serves the form and the assistant; **land it together with R3**, because it lets a new rule go over an ended one that still holds records): `apply/posting-rule.ts:62` → `if (existing && existing.retired !== true && patch.replace !== true)`. The check at line 69 (a replacement keeps a reverse step) already runs against the ended rule, which is what is wanted: records the ended rule still holds keep their way back. Add one unit case: add, end, add again without `replace` → version 3, not retired; and with the form target (`hasRule: false`) → drafted.

### R2 (Medium, a re-pointed proof is weaker) — nothing proves the original M1 case any more

M1 was: a rule reads a stored header Total of the lines; a **line move** on a posted record rewrites that Total; the books keep the old amount.
- At c3b1f1ad6 the only proof was `posting-rule-mirror-guards.test.ts` "a line move rewrote the stored total an ended rule read (review M1)" and it was the kill of `prs2-freeze-reads-rules`.
- At 69817e726 that assertion is inverted (`posting-rule-mirror-guards.test.ts:702-712`: the ticket took its step after the rule ended, so the line move now **succeeds**, total 35.00) — correct under the ruling. But `prs2-freeze-reads-rules` was moved to `posting-rule-customize-form.test.ts:396` ("a stored formula of a posted record was recalculated"): a **header edit** under an **active** rule.
- So, in the posting-rule tests I searched (`posting-rule-*.test.ts`, `posted-freeze.test.ts`, the two unit files; a keyword search, not a full read), no ticket whose rule reads a stored Total really posts and then refuses a line move. What is certain: the line branch of `endedRuleHolds` (`module-runtime-interpreter.ts:5693`, `posting_rule_holds($4::uuid, $2, $1::uuid, $3)` with the line's company) is only ever exercised with the answer "not held". A wrong parameter there, or a line path that stops reaching the freeze, would be green. I read the parameter order and the document lock (`:5652`, `FOR NO KEY UPDATE` before the question) and they are right; the point is that it is unproven, and it is the exact money scenario the packet exists for. The record's "L-1 closed" is true for a header edit only.

Smallest fix: in `posting-rule-mirror-guards.test.ts`, a second ticket that posts 30.00 while the rule is active; line `adjust('15')` refused, Total stays 30.00; end the rule; the same line move still refused; Undo, then it goes through. Declare it as a second kill of `prs2-freeze-reads-rules` (and of `prh-answer-forced-false`, which then covers the line branch).

### R3 (Medium-High, money; blocks unless the owner rules otherwise) — a replacement that changes the posted state lets go of records posted under the old one
The kernel and freeze behaviour is older than this packet (I did not report it at c3b1f1ad6), but the form is new here and makes it routine: with a rule in force it sends `replace: true` and offers every step as the step that posts (`customize-posting-rule.ts:81`, `:241`).
- `postedAmountRules` holds a record only in the **current** rule's posted state (`posted-amounts.ts:162-181`).
- `addPostingRule` lets a replacement name a different post step or reverse step (`apply/posting-rule.ts:92-106`; only "keeps *a* reverse step" is checked, `:69`). I found no compile or admission check that compares a rule with the one it replaces (the compile sees one definition).

Scenario: Ticket posts on Approve (state Approved), Total 30 posted. The owner uses the form to post on Close instead (state Closed). The posted ticket still stands in Approved: the freeze no longer matches it, so a line move rewrites its Total to 35 while the books keep 30 (M1 again; the kernel's own guard is not asked, because the rule reads no line). Every step of that ticket is then refused by the kernel (`0210:407-408`, `postingRule.leftPosted`), and if the new reverse step does not start from Approved it has no way back until the owner puts the old steps back. Loud for steps, silent for the Total. After R1's fix the same happens through End and add-again, which would undo the ruling's promise that a really posted record stays held until its reverse step.

Smallest fix (apply layer, two comparisons): refuse a rule over an existing one (in force or ended) whose post step or reverse step differs, with a sentence ("Records this rule posted stand in <state>; a replacement keeps the step that posts and the step that reverses"). That stops an owner from ever changing the steps, which is an owner decision; say so in the record.
Fuller fix (keeps the freedom): the freeze treats "the kernel holds an entry for this record" as posted whatever state the record stands in, i.e. ask `posting_rule_holds` for every posting rule, not only an ended one (one keyed read per write on a ruled type; `prh-active-rule-asks-kernel` then changes meaning), and still refuse a different reverse step.

---

## Not blocking

### L-1 — records that took the step while the rule was ended are never posted, and nothing says so
After End, Forfeit succeeds and posts nothing (declared on the form: "Its step stops posting"). If a rule is published again, those records stand in the posted state with no entry; the active rule holds them by state; Restore answers `nothing` (`0210:414-415`), then Forfeit posts. Nobody is told which records are in that gap. Suggest one line on the End review card ("records that take the step from now on are not posted, also not later"), no code.

### L-2 — the run-time linked-move refusal is proved by a unit test and a text pin only
`posting-rule-linked-move-runtime-backstop-off` kills `linkedMoveBypassesRule` in `test/unit/posting-rule.test.ts`; that the interpreter calls it (`module-runtime-interpreter.ts:3306-3324` (call at 3309)) is held by the source-order pin in `record-state-writers.test.ts:637`. Declared in POSTING-RULES-3's record; fine pre-tenant.

### L-3 — a wrong-direction race exists only on paper
"Not held" answered, then a posting appears before the write: needs the rule published again, plus Restore and Forfeit of the same record, inside one line write. The line path asks after locking the document row (`:5652-5660`), the header path asks about the row the write already holds, and the kernel refuses a request decided under a replaced release (`0210:350-353`). I could not build a sequence that gets through; not tested.

### Carried, as the record lists them
M-3(3) (a formula that reads the state field freezes every step), L-4, L-7, ICRA L-1..L-3.

---

## Answers to the five questions

### 1. My earlier items, in code

| Item | State | Where |
|---|---|---|
| B1 false control | Closed (test read) | `posting-rule-step.test.ts:903-924`: Kept 0, Forfeit posts nothing, then Recheck must be refused "Only its reverse step takes it out of its posted state". A move is not a field write and no entry is held, so only the lock answers; the one earlier assertion (edit Kept to 150) is answered by the freeze and stays green with the lock off. `POSTING-RULES-1.expected-red.json:479-493` declares that text |
| M-1 raw bank/asset refusals | Closed | `posting-rule-step.ts:169-172` sentences; `:200` regex takes `bank` and `fixedAsset`; reason is the text before the colon, so ICRA's longer message fits; an unknown `bank.*`/`fixedAsset.*` reason falls to the default "The posting rule refused this step (<reason code>)." (`:177-178`), never raw trigger text; `plain-refusals.ts` shows `MODULE_POSTING_RULE_REFUSED` on the page |
| M-2 no run-time backstop | Closed (see L-2) | `posting-rule-step.ts:74-95`, call at `module-runtime-interpreter.ts:3309` before the write; ended rules count |
| M-3 over-freeze | (1) closed by `endedRuleHolds` `:5676-5699`; (2) closed, `POSTING_RULE_FORMULA_SENTENCE` at both derive sites `:5204`, `:6325`; (3) listed |
| M-4 intercompany reversal | Closed | 0212 |
| L-1 | **Header only — R2** | |
| L-2 | Closed | asset sale that credits 1500, mirror debit refused `fixedAsset.costLineRefused`, control `prs2-l2-rule-credit-mirror-stands` |
| L-3, L-8 | L-8 closed (`posting-rule-step.ts:173`); L-3 per the record, spot-checked only (the assertions I read use exact sentences) |
| L-5 | Done by hand | literal names moved to 0210/0211/0212 (still literal: moves again at the next renumbering) |
| L-4, L-6, L-7 | Listed / accepted | |

The Customize form (`apps/web/src/customize-posting-rule.ts`):
- **Unbalanced**: no. Checked three times: the form (`:226`), `addPostingRule` (`apply/posting-rule.ts:88`), and the kernel on every post (`0210:515`, `postingRule.unbalanced`).
- **Wrong company**: no. The entry goes to the record's own company (`0210:399`, `doc.company`); a leg names a role, never a company or an account.
- **Wrong account**: only by the owner's own choice of role, and the sentence on the review card says it ("debit Other current liability, credit Other income"). Roles the platform posts are refused (`apply/posting-rule.ts:81-87`); a role the company has not designated refuses the step (`postingRule.roleUnmapped`). Every select value must be one the form offered (`:120-160`).
- **Twice**: no. One rule per type, a type with document posting is refused, the kernel replays an identical post and refuses a different one (`0210:533-540`), unique key on ordinal.
- **Silently stops posting**: yes in two declared ways (End; a zero amount), and one undeclared and permanent through the form: **R1**. And a replacement that moves the posted state can leave a posted Total free to change: **R3**.

### 2. `posting_rule_holds`
- Shape (`0210_posting_rule_step.sql`, end of file): SQL, STABLE, SECURITY DEFINER, `search_path = pg_catalog, pg_temp`, every name schema-qualified, reads through `posting_rule_last_entry` (the same function the kernel now uses for `held`, `0210:399`, so the freeze and the kernel cannot disagree). Both revoked from PUBLIC; only `posting_rule_holds` granted, to `north_star_module_runtime`.
- What the role learns: one yes/no for a (company, record type, record, rule) it names, inside the trusted tenant and environment. No entry, amount, date or account. Naming another company's real ID and record answers for that company; the role already reads those record rows, and the interpreter passes the stored row's own company (`:5686-5696`). Acceptable.
- A rule ended while a step posts: the post either lands (entry exists → held → frozen and reversible under the ended rule) or is refused as stale. Better than the state-only test it replaces.
- A reversal between answer and write: the answer was "held", the write is refused; harmless.
- Ended and published again: same rule ID, not retired → the freeze is by state again with no question asked. Gap records: L-1.
- A step that ran under another version of the type's rule: the ID is per type (`postingRuleIdFor`), so the read spans versions. The weak spot is not the read but the posted state: R3.
- **Can a posted value change after its rule ended?** By reading, no, when the rule is ended and nothing else changes: header edit and stored formula are proven (`customize-form.test.ts:453-465`); the line move is right by reading and unproven (R2). **Yes in the R3 case** (rule replaced with a different posted state): the gap is older, the form that reaches it is this packet's.

### 3. Migrations
- 0207-0209: `git diff 3f1ca0002 69817e726` over them is empty.
- 0210 vs the reviewed posting_rule_step: only header comment item 4, the two functions, `held := posting_rule_last_entry(...)`, and the one grant.
- 0211 vs the reviewed mirror-guards migration: no difference.
- 0212 vs 0211, `fixed_asset_entry_stands`: one added line (`OR intercompany_entry_undone(x)`). `fixed_asset_source_guard`: `stepped` declared, `'intercompany.reversal'` in the early exit, `OR x.entry_id = stepped`, ICRA's RAISE sentence. Nothing of 0211 lost; `ruled` and `posting_rule_entry_undone` both present.
- Grants in 0210-0212: `posting_rule_holds` → module runtime role; `posting_rule_step` → `north_star_runtime` (as reviewed). Nothing else.

### 4. Controls
- Six new ones (`BATCH-249C.expected-red.json`): each original occurs exactly once; each has an assertion only it can turn red (traced: forced-true → `:475`; forced-false → `:460`, the kernel still refuses Kept so the first red is Amount; company and tenant guards → `:536`, `:541`; active-rule → `:415`; L-2 → `mirror-guards:644`). Genuine.
- Strand check: all eight controls on the two shared functions point at 0212 and their text is there once; `icra-race-register-lock` on 0206 is live (`fixed_asset_register` is not re-created later). No control aims at a superseded body. (`bank-receipt-void-guard` and `prs2-bank-trigger-rule-mirror` share one original line of the 0211 trigger with different replacements and kills; both live.)
- Re-pointed: `prs2-posted-rules-rule-state` — same meaning, same kill. `prs2-freeze-reads-rules` — genuine but **weaker in what it proves: R2**.
- SURF001 exception for `customize-posting-rule.ts`: justified; it imports the model and target types only, renders HTML and builds the member; no data access; same standing as `customize-formula.ts`.
- The two `never` classes: justified. In `link-set-dependents.ts:1-22` an unclassified path already means no set operation is emitted for that link (deny by default); `never` keeps that and records why. So the classification turned a red test green without opening anything: both links are read by the kernel at post time and must have no set operation.

### 5. Port onto `origin/packet/BATCH-249` (f39c049f6)
Already done by the integrator: merge 0d3b17184 took this packet at 4b0e8807d, and 69817e726 differs from that only in `docs/execution/packets/BATCH-249C.md` (shard 156 note, the "reds fixed" line, the evidence lines). On f39c049f6 the interpreter, `posted-amounts.ts`, `posting-rule-step.ts`, 0210-0212 and `BATCH-249C.expected-red.json` are byte-identical to 69817e726; 249's own migrations are 0213/0214 and touch none of these functions.
By hand:
1. Take the record text of 69817e726, and correct its shard numbers: on BATCH-249 the files sit on 153 (customize-form), 154 (mirror-guards), 162 (posted-freeze), 1 (intercompany-reversal-asset).
2. R1, R2 and R3 as commits there; CLASSIFIED (1486 on 249) does not change for R2's extra kill, regen if a control is added.
3. `MODULE_POSTED_VALUE_FROZEN` on a received line: correct and already handled on 249 (98aeb7e3a, `test/helpers/staff-fresh-inflow.ts:795,805`). The freeze now answers before the operation's own precondition; both refuse, nothing got weaker, and no control declares either of those two assertions as its kill; the eleven controls of the four `BUILDER-*` manifests that use the inflow helper kill on grants, On order and source matching, none on the received-line refusal. None went dead. **This branch alone (69817e726) does not have that commit**, so I expect batch 248's staff inflow tests to be red here (inferred from the helper's text, not run); its record says they were not run. Judge CI on BATCH-249, not on this branch.

---

## Not checked
- Nothing was run: no control red reproduced by me, no PostgreSQL, no CI, no browser.
- `db/schema.snapshot.json`, `check:app-release`, the fresh-tenant replay.
- `customize-screen.ts` beyond the posting-rule branch; `render.ts` review card beyond the sentence; the drafter prompt.
- Controls outside the four `BUILDER-*` manifests that might mutate the received-line precondition.
- The 248B merge itself (56 files) outside the posting-rule surface.
- Whether the header Total rewrite in R3 really passes the kernel unseen was established by reading at c3b1f1ad6 (the line write of a rule with no line table makes no kernel call); not re-run.
