# Read of STANDING-YES-1A at 601a5d0ce4, by a reader who wrote none of it, 31 December 2026

ACCEPT WITH MUSTS

Read by code only: b3aa83431d..601a5d0ce4. Nothing was run except a tiny timing of one number pattern. Paths are under the repository, as they stand at 601a5d0ce4.

MUSTS

1. **Live workflows that may prepare an act that asks something stop when the server is updated.**
   - Cause: `proposeDeclaration` (packages/postgres-provider/src/workflow-sdk.ts:616) no longer prints `arguments?: {...}`. That changes the declaration text of every granted act with asked fields, but the SDK version stays the same. The release stored `sha256(declarations)` at go-live (workflow-admission.ts, `sdk_digest`). `#replay` makes the text anew and compares it (workflow-execution.ts:1070); a difference is 'unavailable-sdk-artifact'. Only the LEGACY version has a second try (1056-1067).
   - Scenario: a live workflow may prepare a move with an optional question (worked until today), or one whose reason the code wrote. After the update every new start and every waiting run is suspended with "It cannot go on; start it anew", and starting anew hits the same digest until the company publishes again. If a person says yes to a proposal that was already open, the act is done but the rest of the run never happens.
   - ADR-0073 (844-846) promises that a run keeps the digest it was pinned to. The record does not mention this; its line "What an older run wrote there is left out" suggests older runs go on.
   - Reach today: local stores only (ADR-0073:1219, saving workflows is closed in a signed-in store).
   - Smallest cure: where the digest differs, make the declarations once more in the older wording, as is done for the legacy version. Under that older pin let a journaled `arguments` pass, because `assertProposedInput` (workflow-sdk.ts:624) would otherwise refuse it on replay and quarantine the run. `inputOf` already leaves it out of the act. Add one test with an older digest.
   - Or, if you accept it because no signed-in store can have such a workflow: say so plainly in the record.

2. **One long number can hold up the whole server.**
   - Cause: `askedValues` (packages/postgres-provider/src/act-asks.ts:117) tests the typed text with `/^(-?)0*(\d+?)(?:\.(\d*?)0*)?$/u`. Its parts overlap, so the time grows about eightfold per doubling. I measured 0.09 s at 802 characters and 0.73 s at 1,602 (zeros, a point, zeros, a letter).
   - The 2,000-character check does not protect it: `read` of the sayYes engine calls `askedValues` before it looks at `filled` (workflow-acts.ts:274-275), and it is also called when the answers were found wrong. A form may be 256 KB.
   - Scenario: anybody who may answer one open proposal that asks for a number can freeze the process for everybody.
   - Cure: refuse a number longer than about 60 characters before the pattern, or use a pattern without overlapping parts and strip the zeros afterwards. One unit line.

SHOULDS
- No test shows that `propose` refuses `arguments`, nor that an act asking for an address or a time is refused at saving and rests afterwards (`noBox` in workflow-rests.ts). Only `actAsks` giving null is tested.
- The record names "an address, a time" as having no box. Amounts of money and quantities with a unit have none either (canonical-model/src/asked-fields.ts); say so, a company will meet those first.
- `inputOf` (workflow-answers.ts:769) keeps an older plan's `arguments` when the act asks nothing any more; the gateway then refuses it for good. Leave them out always.
- The review shows an entered value only as a change on the record. One in a field the person may not read, or equal to what is there, is not shown (the yes is still bound to it). Show what was filled in as its own part.
- Going past a ready-before list, and closing work billed in part, also want a reason and are still not asked here; the act refuses in words and can be done on the record's page. The record should say so.
- `(await proposalOf(view, thing))!` (workflow-acts.ts:272) throws if the right goes away in between; answer 'notFound' as four lines further down.
- An empty optional box does not say what the record already holds.
- apps/web/src/move-questions.ts and asked-fields.ts/act-asks.ts now do nearly the same thing twice; use one.
- ADR-0073 has no sentence on who fills in what an act asks.

CHECKED AND FOUND RIGHT
- **One way to a yes.** Only the sayYes engine, through the general button form, calls `answers.yes`. The entry has no ticked half and is marked as no step, so there is no way over several ticked rows, an import or a job; I found none in the assistant, scripts or API either.
- **Asked first.** Required and optional questions come before the review. An answered, withheld or gone proposal asks nothing.
- **No workflow value gets through.** Where the act asks, the plan's `arguments` never reach the act, also from an older stored proposal. New code that passes them is refused.
- **Nothing rightful is lost.** `setField` keeps its `patch`; values of made records are untouched; acts that ask nothing keep the same declaration text.
- **What is done is what was read.** The form's digest holds the answers, the questions and the release; the proposal's digest holds the values, the record's revision, changes and warnings. The proposal is taken under a lock, so two people cannot both do it, and the database checks again at commit that what it rests on did not change.
- **Values.** They go through the ordinary parser, are escaped on the page, limited in length (but see must 2), and are not written to the proposal's row.
- **Who sees the questions.** Only who may be told of the proposal and holds the act's right, as on the record's own page.
- **Another kind.** Refused with force when a workflow is saved; afterwards it only rests, and whoever approves the release reads why. A publish or upgrade is not refused for it.
- **Other buttons.** No other engine has `asks`; without it the general form gets the same object as before. No type, page or act is named.
- **The control is sound.** With the change undone, the code's reason survives and the test turns red for that reason.
- **ci.yml.** 41 jobs before and after, the same names. The four PostgreSQL jobs together name the same 909 shards, none twice, none lost; they were only dealt out again. Outside the shard lists these jobs and the head of the file are the same. The new test file sits in the existing shard 626.
- **CLASSIFIED 2952** agrees with the present tip of origin/packet/BATCH-296, so the record's remark about the count holds.
- No migration, no new right, nothing of the later standing yes.

NOT CHECKED
- No suite, type check, browser or database was run; the record's "red first" and green results are its own word.
- What the page does when a company's own rule refuses an entered value: I only suspect that what was typed is lost.
- How it joins with later batches. origin/packet/BATCH-296 is 5 commits further than this base; I did not try the merge.
