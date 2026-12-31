# ADR-0006: Human-controlled release activation

Date: 2026-07-21
Status: accepted
Tier: Critical (review per `review-tiers`)

## Context

ADR-0001 makes `ActiveReleasePointer` the sole active-version authority. This
ADR decides who may authorize a pointer change. Product releases and tenant
customizations share the same activation path, and neither an AI authoring
client nor a verification service may promote its own output.

## Decision

An immutable `ReleaseApproval` issued by an authorized human is the sole
authority that permits an activation attempt. It binds:

- one tenant, environment, `TenantRelease`, and release content hash;
- one unique approval identity and one allowed activation-attempt identity;
- the expected current `ActiveReleasePointer` identity and fencing/version
  token;
- the human-readable semantic, policy, effect, and migration diff;
- the exact verification evidence and capability-support result reviewed;
- the approving principal, current policy version, decision time, and any
  expiry; and
- the applicable confirmation, maker-checker, and segregation-of-duties
  policy.

The Identity and Policy gateways governed by ADR-0004 decide whether the human
is currently allowed to approve. That authorization check does not itself
approve a release. A release service may execute an approved transition, but
it cannot mint, broaden, retarget, or infer the approval.

Approval metadata on `TenantRelease`, activation receipts, and UI status are
references or projections of `ReleaseApproval`; they are not parallel approval
authorities.

Immediately before execution, the release service rechecks the approval,
current policy, candidate identity/hash, compatibility and migration state,
and expected pointer. It atomically claims the approval by inserting exactly
one immutable `ReleaseActivationAttempt` under a uniqueness constraint on the
approval identity. Retries resume that same attempt idempotently; a second
attempt requires a new human approval even when the first failed before pointer
compare-and-swap. The service then uses compare-and-swap, reads back the
pointer, invalidates affected caches, and runs active verification. The
`ActiveReleasePointer` remains the sole record of which release is active;
approval is permission for one attempt, not a competing active-version
authority.

AI agents, visual builders, compilers, verification workers, and application
authors may prepare candidates and evidence but cannot approve or activate.
Protected candidates require an approver distinct from the author when policy
declares maker-checker separation. Rejection, failed activation, halt,
compatible rollback, and governed forward-fix decisions retain their full
human and machine evidence. Selecting a prior release for rollback requires an
equally explicit authorized decision and never reverses business transactions.

## Consequences

- Product and customization releases use one attributable governance path.
- Approval cannot be replayed for a different tenant, environment, release,
  hash, evidence set, or pointer state.
- An automated executor can perform mechanics after approval but cannot decide
  what becomes active.
- Pointer rollback is allowed only when data and runtime contracts remain
  compatible; migrations are not assumed reversible.

## Evidence

- Plan sections 5.4, 9.1, 10.1, 11.3, and 15.3 require permission-gated human
  approval, compare-and-swap activation, read-back, verification, and history.
- REFERENCE only: prior repository
  `docs/erp-trust-data-lifecycle-plan.md` at `chess@668a60b`, sections 3-4 and
  7, for separate approving-human attribution and maker-checker evidence. No
  prior implementation or runtime contract is admitted.

## Enforcement

G1 must test exact approval binding, current-policy recheck, stale-pointer CAS,
atomic single-attempt claim, idempotent attempt resumption, refusal of approval
replay, read-back, activation history, compatible rollback, and absence of
ambient activation. G6 must prove that authoring and customization agents
cannot self-approve or self-activate. Protected-candidate tests must refuse
self-approval.

## Amendment 2026-12-20 — a sole owner may approve their own design (accepted)

Owner decision, 2026-12-20, in the owner's words: "Allow sole owner". Until
now a second person had to approve every design, so a person running a
business alone could never make a change live. One exception to the
separation above, and no wider (SOLE-OWNER-APPROVAL-1, migration 0209):

- **The exception.** The author may approve their own *design*: a Customize
  change (a composed role included) whose patches they all authored, that is
  not an upgrade to a new platform release.
- **Its condition.** At the moment of the decision the author holds this
  tenant's owner seat and no other active person could approve that design.
  "Could approve" is the registered `customize` authority itself, asked for
  every other active staff account of the tenant and environment, and for
  every person re-enrolling a lost passkey (they still count as the second
  person; the owner may remove them or wait); an invited person who has never
  enrolled, or a suspended or removed one, does not count.
  One database function (`staff_sole_owner`) answers it for the Decisions
  page, the signing and the verifier. The verifier asks again in the
  transaction that records the approval, after the shared release-approval
  authority lock and the policy epoch that appointing, raising and removing an
  approver take exclusively. A second approver who appears first refuses the
  press plainly, or makes a signed decision terminally not applied; the
  design then waits for that person. Once a second approver exists the rule
  above holds again by itself: there is no setting, flag or permission.
- **Unchanged.** Platform releases, and until the amendment of 2026-12-30
  below also upgrades; appointing approvers or owners, business approvals inside the application (X30; one exception since
  2026-12-21, below), AI employees,
  worker processes and API keys. A draft the assistant wrote for the owner
  counts as the owner's, and the review says so.
- **The same review.** The owner reviews the exact prepared content with the
  same evidence and a fresh passkey proof; the page says "You are the only
  person who can approve changes, so you are approving your own change.
  Nobody else has checked it. To have a second person check changes, name a
  reviewer." and the button reads "Approve my own change".
- **Recorded for ever.** The signed terms carry `ownApproval` (reason
  `sole-owner`, the number of people who could approve: 1, who drafted it,
  and every person who could approve and was removed, deactivated or sent to
  recovery in the last 30 days, with who did it and when) and
  the release approval row carries `staff_own_approval`, written only by the
  `zzz_staff_own_approval` trigger, which refuses any other own approval. The
  author's request history on the drafting screen says so ("Approved by you,
  its author: ... nobody else checked it"), the Decisions review names those
  departures, and Customize's change history marks the change "approved by
  its own author; nobody else checked it" for everybody who may open
  Customize; `self_approved` still means what it says.
- **No wait (default until the owner rules).** An owner can remove the only other approver
  and approve their own design at once; that is recorded, named on the own
  approval, and not blocked. A waiting time, if ever wanted, is one constant
  beside `staff_approver_departures`, the one place that answers who stopped
  counting and when.
- **Not asked again at go-live.** The worker makes an approved design live
  from the stored approval; it does not re-ask whether the owner is still
  alone. The decision is the approval: the rule is asked when the owner
  approves, again in the verifier's transaction and by the row trigger, all
  under the approver lock. An appointment or removal in between voids stored
  approvals through the approver policy version; an enrolment or
  reinstatement of an already eligible person in between does not, so that
  design goes live self-approved although a second person could by then have
  approved it. The window is one worker pass, the approval was valid when
  given and is recorded as such, and re-asking at go-live would let a later
  arrival silently cancel a decision already taken; accepted.
- **Platform upgrades for a tenant with one person** came with the amendment of
  2026-12-30 below.

## Amendment 2026-12-30 — a sole owner may approve a new version with their own changes in it (accepted)

Owner decision, 2026-12-30. Asked "May someone who runs a company alone approve our
new versions themselves?", in the owner's words: "Yes, allow it". Told with the
question: only while nobody else in the company can approve; the page says plainly
that nobody else has checked it; as soon as there is a second approver, that person
has to do it. Until then a company of one person could never take a new version once
it had made a change of its own. It widens the exception above and adds no second one
(UPGRADE-REPAIR-1, migration 0481).

- **What it covers.** A platform upgrade of this tenant that replays exactly the
  changes of its live design, each byte for byte by the approvals that put them there
  (`staff_upgrade_replays_live`), in the order they were applied, and nothing else: a
  change in it that is not live is refused as before, and so is one that is only tied to
  the same release. A platform release that is no company's upgrade stays as it was.
- **Whose changes they are does not matter.** An upgrade carries every change the
  company ever made, also those of people who left; they were approved one by one and
  are live. For a design it still has to be the owner's own, every part of it.
- **Its condition is the one above**: the owner's seat, and nobody else who could
  approve it at that moment, a person in recovery counted; never an AI employee, an
  automation principal or a key; a fresh passkey. Asked at the review and the press, by
  the verifier, and by the approval row.
- **Whoever answers what a new version asks counts as its maker**, as the author of a
  design does. Nobody approves their own answers, except by this same exception.
- **Recorded** in `staff_own_approval`, as above, with who could approve and left in the
  last 30 days. The review says: "You are the only person who can approve a new version,
  so you are approving this one yourself. Nobody else has checked it with your own
  changes. To have a second person check new versions, name a second approver."
- **A design reviewer does not count here.** Somebody who reviews designs only may never
  approve a new version, so an owner beside whom there is only a design reviewer is the
  only one who can. The page therefore speaks of a second approver, not of a reviewer.
- **Where everybody who can approve made a change that is live**, the owner decides since
  the amendment of 2026-12-31 below.
- **Where every live change is by people who left**, the owner made no part of the version
  and approves it in the ordinary way: no sentence, and no own approval in the record.

## Amendment 2026-12-31 — the owner approves a new version where everybody made changes (accepted)

Owner decision, 2026-12-31. Asked "When everyone who can approve has made changes, who
approves our new version?", in the owner's words: "Owner, when stuck. The owner may
approve, but only if nobody without own changes can." It widens the one exception above
once more and adds no second one (OWNER-WHEN-STUCK-1, migration 0503).

- **What changes.** For an upgrade, "nobody else could approve it" becomes "nobody else
  could approve it who made no part of it" (`staff_owner_decides`), asked where it was
  asked: at the review and the press, by the verifier, and by the approval row. Everything
  else of the amendment of 2026-12-30 holds, that it replays exactly the live changes too.
- **Who made a part**: whoever wrote a change that it replays, or gave the answers it
  carries. Whoever cannot be told to have made one counts as somebody who can approve, and
  the owner waits. So does somebody in recovery who made none.
- **Only the owner's seat.** Another approver who made a change is refused as before and
  reads that the owner can approve it now. Where no owner can, nobody may, and the page says
  to name another second approver, who made none.
- **A design stays as it was**: whoever else can approve it does, whatever they made.
- **Said and recorded.** The review says: "Everybody who can approve a new version has made
  changes that this one carries, so you are approving it yourself, as the owner. Nobody who
  made none of them has checked it. To have somebody else check, name a second approver who
  has made no changes." `staff_own_approval` has the reason `owner-when-stuck` and names the
  others who could approve and had made a change (`makers`), beside those who left.

## Amendment 2026-12-31 — one step back in the real sign-in is a decision like every other (accepted)

Decided by the desk on 31 December 2026, on the owner's word of that day that it decides
openings inside the product (ROAD-SIGNED-1). Until then a store with the real sign-in had no
step back at all.

- Whoever may change the application asks for it, from a change of the company or from a new
  version of ours. Whoever asks is its **maker**; who made the version that comes back decides
  nothing here.
- Somebody else approves it with their passkey, or the sole owner by the exception above, with
  the same record. A design reviewer may approve the way back from a change, never from a new
  version of ours.
- That a version was live once is no shorter way. A right given by name only, a role that names
  more, and an approval that goes are asked of whoever asks, when it is prepared, read, signed,
  recorded and when it goes live. The last one needs the owner's seat.
- It goes back one step, to the version whose go-live the live one followed, by the evidence that
  version was approved with. Another go-live in between ends the request, and it says so.

## Amendment 2026-12-21 — a business approval with a named approver (accepted)

Orchestrator ruling, 2026-12-21, under the owner's 2026-12-20 decision
(OWNER-APPROVER-1, migration 0222). It covers approvals inside the application
(X30) and no others:

- **No approver named: unchanged.** The person who asked is refused unless the
  approval says the requester may decide, a sole owner included.
- **An approver named** (a staff role the owner made): a holder of that role
  who holds the Approve right in the record's company decides. A person who
  holds the owner seat and that right, in the role or not, may also decide,
  their own request included, but only while no other person holds the Approve
  right by any route. Other people are counted as above (active or re-enrolling
  staff accounts; never AI employees or automation principals), under the
  policy epoch and the account rows held for share. As soon as one other person
  holds the right the asker is refused, owner or not, and the page names who
  can decide.
- **Asked again when it is used.** An approval counts only while its decider
  would still qualify, so an unused sole-owner approval stops counting once
  another person can approve.
- **Recorded.** The decision's audit row names everyone who lost the Approve
  right in the last 30 days, how, when and by whom; the record's history says
  "Approved by the person who asked; nobody else checked it" with those names.
- **The role, not only the right** (amended 2026-12-22, migration 0236, under
  the owner's ruling of 2026-12-20: a sole owner approves alone; the second
  person stays when someone else can approve). The owner does not decide alone
  while another active person is in the named role in that company, whatever
  version of the role they hold; the page names them and says to give them the
  role again or to name another role.
- **By amount, in steps** (APPROVE-BY-AMOUNT-1, 2026-12-24, migration 0300). An
  approval may name up to three approvers, each from an amount up, asked in that
  order; every step is a request of its own under the rules above. The person who
  asked decides none of them, with the sole-owner exception read per step: at the
  owner's own step it is for an only owner, since nobody else could give it. One
  person gives one step. The owner may give a second one only when no other active
  person could give that step, or the one the owner already gave, at that moment,
  decided in the database under the lock; the history then says that one person
  gave both. A yes that stands in the way is given again by the other person.
- No permission or grant is added or widened.
