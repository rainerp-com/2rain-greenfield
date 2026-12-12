VERDICT: MERGE
Confirm read of packet FILL-FROM-FILE-1-S1 at 67f86d2d9 (fix round = git diff 3e091d404..head; no main merges in range). Read-only, nothing run.
All eight findings and the ruling are fixed in the code itself; no new silent harm found. Item 1 is a one-line control correction to make at the train; it needs no further read.

FOLLOW-UPS (none blocks)
1. The C3 control is red because the route crashes, not because a refused value got through. test/evidence/FILL-FROM-FILE-1-S1.expected-red.json:142
   turns "value === null || !file" into "!file" (packages/runtime/src/file-read.ts:358). The 5000-character value is then null, and line 365
   calls normalise(null), which throws. The route swallows the throw, so zero fields arrive and the declared message fires on a crash.
   Without the crash that assertion would pass (the good value is dropped as a duplicate). Production is right; the control certifies nothing.
   Correction: mutate admitValue's own refusal instead (file-read.ts:287 and :321, the length checks) so the long value really is proposed.
2. Finding 3 ("Check this" kept when the person takes the file's value) is fixed, with no test. apps/web/src/surface-client.ts:1574-1616:
   the "File says" button now re-runs mark(event, true), which sets the value, keeps the check tone and the reachable source words.
   Read by eye only; the record lists the browser spec as owed.
3. Finding 6 is fixed, with no test for either half: layout intersection (apps/web/src/form-fill.ts:143-164, same layout pick as the renderer,
   component-registry.ts:3151) and opening "More details" (surface-client.ts:1603-1605). The record says no first-party form has a layout.
4. Finding 1, pop-up half: the route now builds the page's own resolver (form-fill.ts:445-470), but the test pop-up has no condition
   over a declared value, so that path never runs in a test. If loading fails the resolver is absent and the condition fails closed.
5. Never-fill in pop-ups (form-fill.ts:193) has no control; the control covers record forms only (:165). The preset matches English words
   in the field id (file-read.ts:95): "Banking details" or "Remit to" added in Customize would not match. The record says it is a name guess.
6. Company and edit tests use random ids only (test/postgres/form-fill.test.ts:783, :827, :851), never a real company or record the person
   lacks. The guard itself is sound: the company must be the selected one in the person's own offered list (surface-runtime.ts:5658-5691).
   The storage floor accepts any company id for a granted person (record, "For the confirm read"), so the route is the one company guard.
7. Discard and the every-exit retire accept any stage id the caller names (form-fill.ts:628-650); the database function retires any of the
   caller's OWN unattached stages, form stages included (0136:415-425), not only read stages as the comment says. Own files only.
8. Staging frees the person's own read stages older than 5 minutes (0138:237-243). A batch that takes longer than that to upload loses its
   first files and the person reads "Add it again". Fails closed.
9. The C1 control shows the route and the form share one set; no control isolates the writable, assigned or create-only subtractions.

CHECKED AND HOLDING
- 1 button: drawn only inside the request scope the page server opens when it holds the route (app-server.ts:233-236, form-fill.ts:282);
  with the switch off the page shows the disabled button and the reason. Unit and postgres tests cover both.
- 2 never-fill preset applied in the one function the form and route share; payment terms asserted absent from both, with a control.
- 4 every exit of start retires (form-fill.ts:644-651, control); discard; read-once (0138:283-294) also closes parallel starts; sweep rule
  stated (0138:303-306) and a timer sweep owed. Try harder re-stages, so read-once does not break it.
- 5 new tests for pop-ups, edit, company, never-fill, leaks, pool limits on a clean state; controls for C1, real C5, C8, edit, both pop-up
  claims and retire each remove one refusal and hit their own message. Bound SQL parameters stay referenced in the SQL mutations.
- 7 floor for stopped or failed reads (form-fill.ts:774-777), 5x tier above 100K tokens (composition-root.ts:479), cut-off notice (:760).
- 8 record wording corrected: fixed switch equal to Recommended until ai_settings; company "from the page string"; A9 unproven until s1b.
- Nothing saves: the route still invokes no operation. No file is sent with the switch off: both paths check before any read.
  Another person or tenant cannot read a stage: identity comes from the request, and the principal bind has a control.
- Counts are real: 13 postgres subtests, 13 unit tests, 14 controls. Shard 77 is wired in ci.yml, package.json and the producers list.

NOT VERIFIED
- No test or control was run; every red or green statement is from reading. I did not read the expected-red runner's exact-kill rule.
- That the C5 "route saves a record" mutation's invoke succeeds (if it threw, the route would swallow it and the control would stay green);
  the record says it was reproduced red.
- That the C1 mutation leaves the company subtest green (its field comparison is on another form).
- Gate claims (typecheck, lint, 1427/1428 unit, snapshot) are plausible but not rerun. Provider behaviour and prices are not checked.
- db/schema.snapshot.json was not reviewed.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. All eight findings and the ruling are fixed.
Integrator items:
(1) Correct the C3 control so it reds because a refused value gets through, not because the route crashes.
(5) Add a control for "never fill" in pop-ups.
(6) Add one test with a real company and a real record the person lacks.
(7) Discard and retire accept only read stages.
Owed in s1b or hardening:
(2)-(4) a browser spec for "Check this", layout and More details, and pop-up declared-value conditions.
(8) the stage expiry must not drop a slow batch's first files; make it a per-batch lease.
(9) isolate C1's subtractions.
