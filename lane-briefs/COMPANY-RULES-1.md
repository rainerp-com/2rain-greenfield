# COMPANY-RULES-1, SLICE 1: the result, its checks, the compiled list, removal, and the proof that customer B is untouched
YOUR ID: COMPANY-RULES-1. CRITICAL (a customer's code on the server, permissions, money later): full review rounds. Branch packet/COMPANY-RULES-1 (holds the approved design), merge the newest origin/packet/BATCH-263 (537029b7a or newer) into it first. Model claude-opus-5-6.
READ FIRST: on your branch docs/execution/packets/COMPANY-RULES-1-charter.md (the owner's, binding, never edit it) and COMPANY-RULES-1-design.md (approved after its one independent read: the binding design); the review on origin/claude/review-COMPANY-RULES-1; FIX-252.md in this folder (working rules, PostgreSQL here, the owner's decisions of 23 December); the top of docs/execution/current-plan.md.
BUILD SLICE 1 ONLY, exactly as the design's section 9 names it. Not the press (slice 2 waits for BILLED-CHARGE-1), not the separate process, not signed-in writing, no assistant.
1. FIRST PROVE, by a test, how our own setup puts a rule into the release of a signed-in customer. If there is no such way today, stop, write down exactly what is missing and the smallest honest way, push that as `docs(COMPANY-RULES-1): STOP, a question`, and go on with the rest.
2. The yes/no result per prepared step; the `proposable` mark in the step catalogue (first version: move a linked record, make a record once; never on an action that posts or needs an approval); the ONE merged list built by the compiler, a type of its own, with the architecture test that nothing else reads the stored steps; refusals at drafting; the reader number only when a rule is present (next free 194); the change that removes a rule.
3. The plan and ADR-0073 amendments, word for word from the design; nothing wider. Never the short "no tenant scripts": always "no tenant scripts with posting or approval authority".
THE TEST THAT MATTERS: change customer A, customer B stays exactly the same: B's content digest and every artifact digest before, after and after removal, equal to the digest pinned before this packet. No shared switch, menu, screen or word changes for anyone who has no rule.
STOP AND ASK (push `docs(COMPANY-RULES-1): STOP, a question`): a new or wider permission, a rule that acts with nobody watching, posting without a person's yes, network access, tax. Signed-in review keeps refusing rules in this slice, in code and in SQL.
Until slice 3 only code written by us runs as a rule. Do not use, read or mention the LOST-UNIT trial.
PROOFS: every row of the design's table that says "1:", each test asserting the REASON, each with its control that turns it red. NUMBERS: no migration expected; if one is needed 0277 (0276 is BILLED-CHARGE-1's). New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often to packet/COMPANY-RULES-1. Push the code alone as `fix(COMPANY-RULES-1): slice 1, code final`; the review starts there. Then gates, controls red, the packet record docs/execution/packets/COMPANY-RULES-1.md (at most 80 lines). No PR, never main, never force.


OWNER'S ANSWERS (2026-12-23), they settle the open questions of the design:
- People at a customer may write rules in the real sign-in; a second person approves. A sole owner may approve their own rule.
- The assistant may be on in the real sign-in for the first customer that wants rules. The rules themselves get no network access.
- Start without the booking's own Return button.
- Nothing is switched on in the real sign-in before the owner says yes to the page of change kinds (track A): build it behind a switch that is off and that no customer can turn on.
- Later slice (after slice 3): rules that read a record's lines and its linked records, only what the pressing person may read. Keep the shape of slice 1 open for it; do not build it now.

ORDER WITH THE SIGN-IN LANES (20:55Z): SIGNIN-KINDS-1 builds one empty table of change kinds that may be reviewed; your slice 4 uses that table, not a second list. Your slice 3 (separate process) is built once, by you, and the workflow runner will use it later. Both of you edit customization-service.ts: small blocks, no reshuffling.

## The owner's answers (2026-12-23), they settle Q1 to Q13
Yes, exactly as the design advises: Q1 looks and reports; Q2 everyday parts; Q3 money, stock and booking parts, EACH only after its own full review, a sole owner may approve alone; Q5 the assistant drafts all OPEN changes (never approves); Q6 a monthly limit per company, 50 US dollars until the owner names another figure; Q7 the chat for one company that agreed in writing, asking before every change; Q8 clear expired reservations and fill inboxes; Q9 an approved journal reverses on its date, only the exact opposite; Q11 one locked-down account for rules; Q13 going back a version, built last.
Stay CLOSED: Q4 (own posting rules, tax, customer links, the rest of access, other calculations, automations) and Q10 (daily robot work).
The code still SHIPS closed: empty table, settings off when absent; a server is opened only by the installer command that names this ruling. So your tests cover both: closed = today, opened by the command = works, and a kind of Q4 can not be opened even by the command.

## Ruling after code review round 1 of slice 1 (REVISE at 8a67f1a47, 21:30Z)
Full text: claude/review-COMPANY-RULES-1. Fix both blockers now, before going on with slice 2:
1. Point the older control `logic-block-review-quoting` (SANDBOXED-LOGIC-2.expected-red.json) at its new line, run it, and see it red for the right reason. Run `node test/helpers/expected-red.mjs validate` after every change that moves code.
2. The approver reads one plain line: this version does not ask the rule yet, so the action it stands on will be refused until the next version; tested beside `RULE_NOT_ASKED`, so that slice 2 has to remove both together.
Push `fix(COMPANY-RULES-1): slice 1, round 1 done`; only these two are read again.
For slice 2, build with it (the reviewer's three):
- The owner's own example (after 250 hours the unit goes to "Needs service") must WORK also when that stage can not be booked. A migration for it is allowed; one design paragraph first.
- The closed list of steps is asked again when a release is ADMITTED, before anything else of slice 2; the kind is named in SQL in slice 4 at the latest.
- An older server refuses a rule's step it does not know: give slice 2 its own reader number (208; it is free).
Slice 1 joins a batch only together with slice 2, so that no approved rule ever stops an action for nothing.

## Ruling after code review round 1 of slice 2 (REVISE at 78c419dc6, 01:20Z)
Full text: claude/review-COMPANY-RULES-1. One blocker, four small points; no new feature.
**B1. A step a rule asks for does exactly its own move, or finds it already done; anything else refuses the whole press.** Today it is built as "gives the unit back", and that kind also means "finish anyway" and "take another way there".
- The page and the refusal name the unit, the stage it stands in and the stage the rule asks for, in plain words. No yes is offered for a list with a step that will not be done. Never another action than the one the approver saw in the closed list.
- "Already done" means: it stands in the stage the step leads to. Then the page says so and the press goes on.
- Give the rule's step a kind of its own beside "gives back"; do not bend the older kind, and do not change what an action's own steps do.
- Test on PostgreSQL with a loader of at least four stages: a third bookable one, a second one that can not be booked ("In repair" beside "Needs service"), and a unit another hire still has. Cases: the reviewer's two examples (251 hours and On hire elsewhere; in repair), already in Needs service, and the plain 250-hour example. After each refusal nothing changed: stage, charge, booking, stock. One control that brings the old kind back.
**Small, with it:** (1) take your 4f4135c10, and see each of the six database controls red once for its named reason, with real output in the record. (2) A worker that does not start, or a server too slow to start it, is "try again" and nothing is done; only a rule that itself runs too long (measured from the moment it runs) is "the rule failed". Test both. (3) A test where the rule's own move lets go of a loader the hire has. (4) COMPANY-RULES-1.md line 51.
Push `fix(COMPANY-RULES-1): slice 2, round 1 done`; only this is read again. Then slice 3.
