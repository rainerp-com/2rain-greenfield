# BOOKING-SLOT-1 — an owner-built record type books named units in Customize
Status: BUILT. Branch `packet/BOOKING-SLOT-1` from origin/main 034651109 + `audit/rental-customize` c7d81d0d7 (test D, PR #196). Tier Critical by charter (booking writes, grants, assistant); no AGENTS.md §4 Critical path touched; no migration, no rung, no new shard (P in postgres-54, BS in postgres-52). Stops: none (charter note 3 grant path proven, below).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47622584873
Design: `docs/design-notes/BOOKING-SLOT.md` (§3.1, §3.2, §4, §7.1, §8, §9 slice 1) and `docs/execution/reviews/BOOKING-SLOT-design-confirm.md` (notes 1-5, Q2).

## Claims
1. `declareBookableResource` records its choices and writes nothing; a resource declared alone compiles (C15).
2. `declareBookingSlot` (scheduled; Hold/Confirm/Cancel) writes the three operations byte-equal to the frozen golden under the §10 map, `label` the only added key (A1); floors unchanged by constant name (A3).
3. The first role on a resource mints exactly one permission (`<res>_availability`, read on the resource) and its Q2 query; no existing permission changes (C3). A later role verifies them and writes neither.
4. The owner must be `entityOwned`, so a booking's company is the owner record's persisted company (C2).
5. Every refusal cause has one plain sentence with the blocking ID appended, under two codes registered in the union, AUTHORING_RULES and the repairable list (E3).
6. Preview: role and tasks, who may hold, "New permission: See {Resource} availability, granted to nobody." (E3).
7. An administrator can grant the minted read: with every grant row revoked the read is denied; a live grant row serves it (P, charter note 3).
8. A rental order holds and confirms U-7; a second overlapping hold is `booking.noLongerAvailable` (C1, P).
9. Q6 holds, more strictly than §8 assumed: on main the assistant can plan none of Hold (nested `interval` argument), Confirm or Cancel (no child-read coverage for tenant booking operations), so nothing is planned, asked or run; without a person's server-issued grant the gateway refuses Confirm and Cancel; with it the person confirms (E2).
10. A drafted slot change set (BS01, rental) stays unpublished through draft and approval until a person activates it, then holds a unit through the released command (E1). BS01-BS05 are eval cases (one per business), scored by `runBuildCase`.
11. Test D S13 flips to accepted (truck role on the rental order, compiled in the sandbox); RENTAL-CUSTOMIZE-GAPS.md row S13 updated (D1).

## Decisions
- Slot retirement does NOT ship in slice 1 (charter note 4): the slot patch's `choices` is non-null; retirement lands in slice 2 with the anchor-retire guard (C5), C6 and C9, because retiring an anchoring slot without the guard would drop a block or eligibility rule (§3.3.2). Resource retirement ships (allowed only while no role books it).
- Drafter retire actions are deferred with slot retirement; resource retire is patch-level only.
- The "resource alone" sentence is shown in the Customize change list (`customize-screen.ts` describe), because the release diff of a resource alone is empty by design (§3.1); render.ts stays definition-based (release-diff-binding re-renders it).
- A slot drafted in a later change set than its resource finds the declaration from the resource's existing role, else assumes the default 900 s hold; a resource declared earlier with another hold and no role yet is refused "Make {Resource} bookable first" (owed below).
- `steward: null` is already in slot choices so slice 2 does not move slice-1 slot revisions.
- holdId rename (note 5): `customization-upgrade.test.ts` and `build-eval-booking-rules.test.ts` compute eligibility revisions from `holdId`; no stored literal existed, so they moved in the member commit with no text change. `booking-rule-eval.ts` invokes `custom_visit_equipment_hold`.
- Upgrade replay admits both kinds; a retired owner update or resource read is named RETIRED_TARGET by its ID (C8 shape, no control).
- Grant path (note 3): the minted permission is an ordinary tenant permission bound by `customPermissionBindings`; administrators grant through `platform.current_policy_permission_grants` (the rows the local demo writes at publish). No grant writer added.
- Q2: §11.3 carries the two lapse sentences.
- BS01's "a unit marked Down" half moves to slice 2 (block on member-built slots, S12b).
- E2 deviates from §8's premise ("holds without new code"): on main the assistant cannot plan these commands at all, and no record-page form offers a single-unit Hold (only X17 exact sets have one). Q6 holds vacuously; enabling them is product work outside §9 slice 1, filed as owed, not built (no silent harm: every path refuses before writing).
- `test:agent` now takes the exclusive test lease: E2 stands up ephemeral PostgreSQL (test-lock-observability rule).
- Shards: P in postgres-54 (est. 150 s), BS in postgres-52 (est. 230 s); both under the 480 s budget; no new shard.

## Controls (`test/evidence/BOOKING-SLOT-1.expected-red.json`; all target TS, CLASSIFIED stays 575)
- `booking-slot-owner-company` -> C2 `shared owner type refused with its entity ID`.
- `booking-slot-no-wider-grant` (mint availability with action `update`) -> C3 `permission diff is exactly the minted IDs`.
- `booking-slot-resource-writes-nothing` (mint the query in the resource member) -> C15 `resource alone compiles; first slot mints availability`.

## Gates
- Full CI green at 55342da1c (the `CI tier:` line). An earlier full at 5f1f3b069 (run 47620184000) was red on the test-lock lease rule (fixed: `test:agent` exclusive) and a browser-locator timeout in customer-statements (unrelated; 11/11 locally on this tip; green in the final run). Evidence at 5f1f3b069 (only the lease line changed after): files (P, BS, build-eval-booking-rules, E2, U) green https://github.com/rainerp-com/2rain-greenfield/actions/runs/47618915334; controls (3 of 3 killed as declared) green https://github.com/rainerp-com/2rain-greenfield/actions/runs/47618917030. No snapshot run: no migration, release or generated file changed.
- Local: tsc, eslint, prettier; unit suite 1058/1058; P, BS, E2 (Docker) green; test D 40/40; customization-upgrade 83/83; architecture repository-hygiene, test-reachability, expected-red-live-target (CLASSIFIED 575 unchanged), dependency-boundaries, module-press-law green; controls 3/3 reproduced; check-records: no BOOKING-SLOT-1 finding. Preflight: records/hygiene green after unshallow and inventory fix; lock-observability fails on the sandbox root (as other cloud lanes record).

## Test it yourself
1. `node --import tsx --test test/unit/customization-booking-slot.test.ts` (8 tests, ~1 min) and `node --import tsx --test test/unit/rental-customize-discovery.test.ts` (S13 accepted).
2. `corepack pnpm dev`, open Customize, add record types "Equipment" (Name, Status: Ready/Down) and "Rental order" (Name), company-owned; activate.
3. Ask: "Each rental order books one equipment unit." Read the preview: "Rental order can book one Equipment in the role “Equipment”: adds Hold, Confirm, Cancel.", "Anyone who may edit a Rental order may hold its Equipment.", "New permission: See Equipment availability, granted to nobody." Approve, activate.
4. Grant: the local demo grants every release permission to its demo roles at activation (the administrator step); elsewhere an administrator adds the grant row. Test P proves deny-without-grant and serve-with-grant.
5. Hold, Confirm and the overlap refusal have no in-app control yet for a single unit (owed below); run them scripted: `node --import tsx --test test/postgres/booking-slot-customize.test.ts` (Docker, ~4 min): grant revoked -> availability denied, granted -> served; order A holds and confirms U-7; order B's overlapping hold is `booking.noLongerAvailable`.
6. Add a record type "Pickup" shared by every company and ask "Each pickup books one equipment unit": no role is drafted (only company-owned types can book; the member refuses "Pickup must belong to one company to book resources; types shared by every company cannot." with its ID).

## Owed
- QUOTE-LAPSE-CANCEL (Q2): after X4 date triggers, a workflow asks a person to approve Cancel when a quote lapses.
- Slice 2: slot retirement with C5/C6/C9, tracked Start/Return, ChangeInterval, no-copy block (S12b, C4, C14), party resource (C16), class bridge.
- Drafter: chain-aware lookup of a resource declared in an earlier change set without a role (needed for slice 4's 20 positions).
- In-app single-unit Hold/Confirm/Cancel (BOOKING-SLOT-UI): a record-page task form, and assistant support (nested `interval` in `session.ts` #planStep; child-read coverage for tenant booking operations in `domain/src/app/capability-children.ts`); E2's assertions flip then. No screen walkthrough was run in this cloud lane.
- Live (model) eval of BS01-BS05 (scripted only here).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "BOOKING-SLOT-1",
  "base": "c7d81d0d70b8f749891ef02051f75b50dbbf6a31", "head": "23ce303af73979e16ac44e80eb2788cc76b0bd73",
  "changedPaths": [
    "apps/web/src/customize-screen.ts", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts",
    "packages/customization/src/apply.ts", "packages/customization/src/apply/booking-slot.ts", "packages/customization/src/apply/shared.ts",
    "packages/customization/src/authoring-rules.ts", "packages/customization/src/booking-slot.ts", "packages/customization/src/index.ts",
    "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts",
    "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts",
    "packages/postgres-provider/src/customization-service.ts", "test/agent/booking-rule-eval.ts", "test/agent/booking-slot-assistant.test.ts",
    "test/agent/build-eval-cases.ts", "test/agent/build-eval.ts", "test/architecture/repository-hygiene.test.ts",
    "test/evidence/BOOKING-SLOT-1.expected-red.json", "test/fixtures/booking-slot/visit-equipment.golden.json", "test/helpers/booking-rule-fixture.ts",
    "test/helpers/reachability-producers.ts", "test/postgres/booking-slot-customize.test.ts", "test/postgres/build-eval-booking-slot.test.ts",
    "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-booking-slot.test.ts", "test/unit/customization-upgrade.test.ts",
    "test/unit/rental-customize-discovery.test.ts"
  ],
  "symbols": [{"path": "packages/customization/src/booking-slot.ts", "name": "applyBookableResource"}, {"path": "packages/customization/src/booking-slot.ts", "name": "applyBookingSlot"}, {"path": "packages/customization/src/booking-slot.ts", "name": "draftBookableResource"}, {"path": "packages/customization/src/booking-slot.ts", "name": "draftBookingSlot"}, {"path": "packages/customization/src/booking-slot.ts", "name": "bookableResourceTargets"}, {"path": "packages/customization/src/booking-slot.ts", "name": "bookingOwnerTargets"}, {"path": "packages/customization/src/booking-slot.ts", "name": "retiredBookableResources"}, {"path": "packages/customization/src/booking-slot.ts", "name": "bookingSlotMessage"}, {"path": "packages/customization/src/apply/booking-slot.ts", "name": "declareBookingSlot"}, {"path": "test/helpers/booking-rule-fixture.ts", "name": "bookingRuleChain"}]
}
```
