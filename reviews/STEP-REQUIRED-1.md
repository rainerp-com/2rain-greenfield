Verdict: ACCEPT
5b5f3f77e4c0c2602792e2726125446fb94cb90f

Code review of STEP-REQUIRED-1 against its base 13bc904ac. Read by `git show/diff/grep` only; no test was run. No blocking point.

## Is the ordinary grant still proven refused?
Yes, for every move with a step, before anything else is judged, and not by the review's answer.
- `issueOrdinaryGrant` must throw the confirmation error (`release-verification-service.ts:3322-3333`). For such a move it can come only from `requiresIssueReview`, which asks nothing but whether the move has a linked step. A missing right, a new type or an unreadable link cannot produce it, so the proof is as strong for a new type as for an old one.
- The review through another channel must be refused. The same review through the page then has to go through, so that refusal came from the channel and not from a missing right.
- Both stop the go-live at line 3348. The control `step-required-ordinary-grant` breaks this and the go-live stops.

## Which answers the review may give now
| Answer | When it is accepted | Why it is no wrong answer |
|---|---|---|
| `linkEmpty` | the link is empty | nothing to act on, no token (as before) |
| `noBooking` | hand over, take back; both rights held; no earlier booking told | the database was read and has none (as before) |
| `unavailable` | hand over, take back; the check itself finds in the policy tables that it may not read the type | the database must refuse that read. If its wall were broken the answer would be another one, and the go-live stops. With the right in hand it stops too |
| `permission` | may read, may not press | the same, for the press |
| `refused` | make, bill, set a field, clock, post | the check runs none of them; no token (as before) |
| `wrongState`, `needsApproval`, `notAsApproved` | from the first stage and the approvals in the design | no token, unless the owner said "go on without it" |
| `move`, `alreadyMoved`, `letGo` with a token | every step is a move that can run, no approval is missing, no company rule | not a refusal: it is the page's own yes, which a person must press. It names that step, record, revision and outcome, and the check never uses it |

Everything else stops the go-live: an unknown outcome, a line too many or too few, another record, any token beside a step that stops. The two rights are the questions of `booking_require_permission` (0050) with the same tables, person, company and excluded roles. The confirmation asks stage, holder, approval and right again under lock, so a token from a wrong review still moves nothing.

**Every kind of step is covered:** hand over, take back, move, make, bill, bill time, set a field, clock, post, and the steps on the record itself. Each has one line, and a kind nobody named stops the go-live.

**The limit, to be said plainly:** for a type that is new in the change, `unavailable` comes before the booking is looked for. So the check proves there that no yes is given, not that the rule "no booking, no hand-over" works on that type. That rule is one text for all types, is met on types in use, and the booking engine asks it again. Rights on moves are not proven by the check either: it mostly runs with a policy that allows everything, as before.

## What an approver reads
- Two required links that need each other, and a required link to a type only the system writes, are refused when the change is saved, so no approver gets them. The sentence names the types, the links and which one to make optional. It refuses no design that went live before: both failed later in the check's own create.
- Anything else stops at go-live, with the action, type, link, linked type, the wrong and the right answer, that nothing went live, and the way out.

## Owed, small, with the join and without a round
1. `linked-step-witness.ts:135-181`: the line and the token are not compared on WHICH move they name. Scene: a new machine starts in "Check in", which stops bookings, and the action lets the machine go by another button. There both `letGo` and `move` are accepted (line 74), whatever button the review names. Cure: for the step's own move the line names `step.operationId` and the token no other; otherwise the named move belongs to the linked type and starts in its first stage. One unit test.
2. The counts of the gates that were still running when the record was written.

## Join notes
- **279 (RENT-STOPS-1): must be done.** Its new step `collect` acts on the linked record, as `billTime` does. `release-verification-service.ts:3402` knows only `billTime`, so with an optional, empty link the review says `linkEmpty`, the check expects `refused`, and a right design does not go live. Use its `actsOnTarget`: `step.acts !== undefined && !actsOnTarget(step.acts)`. Test: a `collect` step over an optional link goes live, and one over a required link.
- **278 (LOST-SAYS-1):** it brings no new outcome, so the witness needs none. In `semantic-operation-gateway.ts` the return for rules nobody asked (line 2718) has to stay before the rehearsal, which LOST-SAYS-1 may now run twice.
- **278 (LINK-SET-LATER-S3):** in `apply.ts` all the checks after the last change stay: its two and `requiredLinksProblem`.
- **280 (ONE-SHOP-ROLE-1):** nothing shared but lists. No migration here.
- Conflicts in 278: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`.

## Filed
- "Read here, never from the review" is not whole: for a link that fills itself, the record is taken from the review's line and only checked to be one the check made (line 3413). It could read the stored link. No wrong grant follows from it.
- "ONE right answer": a linked record that goes its own way has two (the record says so).
- The way out at go-live says "quote this sentence to support"; the brief wanted what to change, and "take this step off" is that.
