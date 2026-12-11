VERDICT: FIX
1. The record screen does not show the new sentence. On the web, a refused move is rendered from the refusal
   CODE, not from its message: apps/web/src/surface-runtime.ts:3172-3240 shows a rule's own text only for
   MODULE_VALIDATION_REFUSED on a form (validation-refusal.ts:31-44); MODULE_TRANSITION_GUARD_REFUSED falls to
   operationMessageRef (gateway-error-codes.ts:202) and the generic page "The provider refused this operation
   for a reason this application cannot yet present in plain language", with the code as reference. This
   packet changes no web file except the Customize screen, and no test presses Start through the web. So the
   record's "Plain words" and "Test it yourself" step 3 and 4 ("press Start on A-1: A-1 cannot start yet: ...")
   are not what a person sees. Show the guard's message (escaped) on the record page, the board card and the
   form for this code, add a web test that asserts the sentence, or correct the record. Found by reading; I ran
   nothing. Doing step 3 of "Test it yourself" settles it in two minutes.
2. Close the record: Status is "CI RUNNING". Run 48676306724 (on 8fe130fcf) was still pending when I looked;
   dispatch 4 was red. The slice is not eligible until a run on the final tip is green and written down.

PLAIN-LANGUAGE SUMMARY (for the owner)
- The rule itself is sound: the server refuses Start unless the linked record is in the required stage, also with an empty, archived, broken or other-company link. I found no way around it and no leak of another company's record.
- What is not finished: on the record screen the person most likely sees a generic "refused" page with a code, not the sentence that names the blocking record. The sentence exists on the server only.
- Customize and the assistant refuse bad choices with one clear sentence each; the three safety tests are real.
- Good to know: the rule is checked only at the moment of the move, and a rule cannot yet be removed or changed in Customize.

REVIEWED
Tip 61f536655 against origin/main aae9fe1a0 (main is the merge base). Read: the whole diff of the runtime,
guard-move.ts, Customize screen, drafter, patch, render, targets, upgrade replay, all test diffs, the
expected-red file, note sections 2 and 6-10 with the amendments table, the packet record. Read on the tip for
context: the unchanged X3 guard path, the compiler's guard binder, customerDecisionRefusal, lifecycle apply,
workflow gateway, web refusal rendering, composition roots, AGENTS.md critical pathspecs.
Not run: no tests, no pnpm (as instructed).

1. CORRECTNESS: sound
- Server and SQL: yes. guardMove compiles to one X3 formulaRules guard. The move's transaction locks its own row
  FOR UPDATE, reads the linked row FOR SHARE and decides TRUE-only before the UPDATE (interpreter 4563-4580,
  5390-5397). This path is unchanged from main; S1 adds only the sentence.
- Concurrent move of the linked record: serialized by that FOR SHARE; whichever commits first, the other sees
  it. S1 has no two-session test of its own; main's X3 test covers the same lock (x3-guarded-moves 597-676).
- Empty link, archived target, dangling id, other company, no grant: all refuse; each is tested.
- Several links: one rule per link; two rules on one action must both pass.
- Every action into the guarded stage is bound (Start and Resume). The compiler refuses a release where a later
  action enters that stage unbound (formula-validation-bindings.ts:747-791), so adding an action cannot bypass
  the rule silently.
- Customer-decided moves (SQL, no guard) are refused at apply and again by the compiler.
- Checked at the moment of the move only: afterwards the Fabrication can move back or the link can change and
  the Assembly stays Started. By design; say it to the owner.

2. ISOLATION AND PERMISSIONS: no leak found
- The naming read runs only when the person's grant on the linked type's get was authorized for the record's own
  company at this write's policy version (the same set the guard used). Company and archive are predicates of
  the naming SQL. The title is the list title column only if that get selects it. A linked record already in a
  wanted stage is never named.
- Crossed company, archived, dangling, empty and no grant return the identical sentence, no name, no count, same
  code.
- Other receivers of the message: a workflow stores only the code (workflow-gateway.ts:392-399), never the
  message. The assistant acts with the person's own grants. The web shows the code only (FIX 1), so no
  unescaped title reaches HTML today; the fix for item 1 must escape it.
- Labels come from the pinned definition, digest-checked, read as the runtime login; on failure the stored
  sentence is used, which names nothing.

3. CUSTOMIZE: good
- Apply refuses in one sentence: unknown action (lists them), system-moved machine, no such link, target that
  cannot be read, unknown stage (lists them), customer-decided move, over-long sentence. Strict schema, linkedIn
  only, refuses a grouped draft.
- The drafter picks listed ids only; an unlisted link or stage never becomes a member (tested). The form posts
  ids from the same catalog and the server re-resolves them.
- Form, preview and release diff all say the empty-link sentence.

4. CONTROLS: all three are real discriminators
- C-a1 flips the binding: Start passes, four named tests go red.
- C-a2 makes the company predicate always true: the planted other-company record is named.
- C-a3 skips the grant check: the title reaches a person whose grant was revoked.
Archived and dangling are asserted in the C-a2 test but have no mutation entry of their own.

5. RECORD AGAINST CODE
- Does not match: the on-screen sentence (FIX 1); Status (FIX 2).
- Matches: claims 1-6 at the provider level, the rule id prefix, the default sentence, blocking detail (more is
  always false), the new refusal code, the eval exception, shard 73. "Critical paths touched: none" holds
  against the AGENTS.md pathspecs. Claim 6 is tested for a retired linked type only.
- Rule id: the note says "recorded once at save, never re-minted". The code re-derives the trailing number at
  every apply by counting existing rules. A replay of the same chain gives the same id; if an earlier rule on
  the same type and action drops out on upgrade, later ones renumber. Correct the note's wording or store the id.

DESIGN READ ASKS
- Due before S1: A8 met (grant decided before the read; company and archive inside the query; title from the
  get's fields). A9 met (form, preview, and a sentence that never says "every"). A10 met (sentence, unit test).
- A1-A7 (S3/S4), A11-A12 (S2), A13-A14 (S5), the C-c2 addition (S6): folded into the note in this diff
  (amendments table, sections 2.6, 3.3, 4.2, 6, 7, 9). Not code yet, correctly. I checked that the text is
  there, not that each is complete.
- Owner answers Q1-Q8: written into note section 10 as the read asked, including Q4 per company and Q7.
- Housekeeping: the note says its line numbers were re-based; not re-checked.

NOTES (not blocking; carry forward)
1. The naming read ignores the query policy narrowing (the row filter a get can carry). Nothing wires one today
   (composition-root, pilot-composition-root, composed-application-runtime pass none), so no leak now; the
   sibling read for totals fails closed on it (interpreter 2949). S3 must make the naming read name nothing
   under a narrowing. Put it in the S3 line of the note with a control.
2. Rules both ways. The form lets an owner make A wait for F and F wait for A (or a self-link). Two such moves at
   once lock in opposite order; PostgreSQL ends one with a deadlock error. The note defers that handling to S2
   (A11 b). Until then the person may see a raw failure. State it as a residual in the record.
3. No way to remove or change a rule in Customize, only roll back. Two rules on one link with stages that
   exclude each other can never both pass, and a later action into the guarded stage is refused with the
   compiler's sentence, which does not say what to do. Give S2 a remove.
4. Untested: "cannot be read here", the apply sentence for a system-moved machine, the owner's own sentence
   with the appended "(Fabrication F-1 is Open.)".
5. The form sends the action's label, not the chosen operation id. Customize refuses duplicate action names on
   one lifecycle, so owner-built types are safe; built-in lifecycles were not checked exhaustively.

## Orchestrator ruling (2026-12-11)

FIX round, both items: (1) show the guard's own sentence (escaped) for MODULE_TRANSITION_GUARD_REFUSED on the record page, the board card and the form, with a web test that presses Start and asserts the sentence; (2) close the record on a green run (rides an integration train if the queue is still full). Say in the record, in plain words, that the rule is checked at the moment of the move only and cannot yet be removed in Customize (follow-up). Lighter tier: no confirm read needed after the fix unless the fix touches the server guard.
