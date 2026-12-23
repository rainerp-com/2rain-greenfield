# SIGNIN-YES-1: a person's yes inside a workflow is a real signature
YOUR ID: SIGNIN-YES-1. Critical (permissions): full review. Branch packet/SIGNIN-YES-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6.
Read first, in this folder: FIX-252.md (working rules, PostgreSQL here, owner's decisions) and SIGNIN-BUILD-1.md (the design: your slice is W2; section 2 the switch, section 3 the refusals, section 7 the tests).
THE OWNER'S LIMIT, word for word: "Build meanwhile; switch nothing on until I say yes." So after your merge a signed-in company can do exactly what it can do today: the table is empty, every setting is off when absent, no migration, starter or release opens anything, no right is given or widened. Prove it with a test and a control. If a slice cannot be built that way, push `docs(SIGNIN-YES-1): STOP, a question`.
JOB. X42 S1 (docs/design-notes/X42-RUNNER-ON.md): a new kind of decision for a workflow, signed with the person's passkey, used once, bound to the exact figures shown; company, person and right checked again when the step runs. The old door (workflow_decide_approval) stays revoked. Then write the proof run for section 5 item 1 of the design (release approval cannot be forged by the runtime role) as a test, and the text that would close ADR-0073 item 1, marked "for the orchestrator to sign". The scheduler and every automation stay OFF in the signed-in server; say so in one line in ADR-0073.

WHERE THE DESIGN SAYS [I] it was read, not run: prove it first on PostgreSQL; if it is wrong, say so in the record and build what is right.
FILES: main (staff-main.ts), pilot and app are shared with the other sign-in lanes: one small block each, no reshuffling; COMPANY-RULES-1 edits customization-service.ts too. Numbers: migration 0293; no reader unless needed (next free 205, tell it in the record).
No real model call, no key, no network, no secret in a log. Never name another product of the owner in this repository.
Red first; a control for each claim about who may do what, once, and nothing-changes-while-off; the older staff-* and owner-clicks-* tests of section 7 stay green. Push early and often; the code alone as `fix(SIGNIN-YES-1): code final`; then gates, controls, record (at most 80 lines). No PR, never main, never force.

## Ruling after code review round 1 (REVISE at 380e138b0, 21:40Z)
Full text: claude/review-SIGNIN-YES-1. Fix B1: the test that the ERP login can not forge a release approval sets the real company and person, and accepts only the missing table right; then see its control go red for that reason. Nobody signs ADR-0073 item 1 before that.
Settled, in this same round:
- WHO MAY SAY YES (owner's rule of 2026-12-20, the same as for company changes): the person whose own entry started the run may approve its step only when nobody else can approve it; as soon as another active person holds that right, a second person says it. Checked in the database at the moment of the yes, with tests for one, two and a deactivated second person, and a control.
- Waiting steps are not listed while the kind is closed, and never push another decision off the list.
- A yes that no longer applies shows that, not "Confirmed".
- Fill the gates, controls and leftovers of the record; add the two missing controls (an approval from before a retry; a robot as the decider).
Push `fix(SIGNIN-YES-1): round 1 done`; only that is read again.
