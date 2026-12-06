# BOOKING-SLOT-1 — an owner-built record type books named units in Customize
Status: FIX ROUND 2 DONE
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47645220649
Branch `packet/BOOKING-SLOT-1` from origin/main 034651109 + `audit/rental-customize` c7d81d0d7 (test D, PR #196), main 3ce189bc5 merged at fix round 1 (the record-claim base; 76414ec12 merged after the claim head). Tier Critical by charter (booking writes, grants, assistant); one §4-adjacent web file (`surface-contract.ts`), no migration, no rung, no new shard (P in postgres-54, BS in postgres-52). Stops: none — charter note 3 is answered as far as slice 1 reaches: the evaluator obeys grant rows; a member to grant to a chosen staff role is owed, not a stop. Design: `docs/design-notes/BOOKING-SLOT.md` (§3.1, §3.2, §4, §7.1, §8, §9 slice 1), `docs/execution/reviews/BOOKING-SLOT-design-confirm.md`; review `docs/execution/reviews/BOOKING-SLOT-1-review.md`.

## Claims
1. `declareBookableResource` records its choices and writes nothing; a resource declared alone compiles (C15).
2. `declareBookingSlot` (scheduled; Hold/Confirm/Cancel) writes the three operations byte-equal to the frozen golden under the §10 map, `label` the only added key (A1); floors unchanged by constant name (A3).
3. The first role on a resource mints exactly one permission (`<res>_availability`, read on the resource, labelled "See <Resource> availability") and its Q2 query; no existing permission changes (C3). A later role verifies them by permission id, read action, resource, query id, tier, permission reference and read model, and writes neither.
4. The owner must be `entityOwned`, so a booking's company is the owner record's persisted company (C2).
5. Every refusal cause has one plain sentence with the blocking ID appended, under two codes registered in the union, AUTHORING_RULES and the repairable list (E3).
6. Preview: role and tasks; "Anyone allowed to change a {Owner} and see {Resource} may hold, confirm and cancel its {Resource}."; "Restricting Edit on {Owner} does not stop Hold, Confirm or Cancel; restrict those three separately."; "New permission: See {Resource} availability. Roles with every permission receive it; no other role does." (E3).
7. The read evaluator obeys grant rows for the minted permission: with every grant row revoked the read is denied; a live row serves it (P). This is not an administrator's grant path: roles with every permission (Admin, the demo roles) receive it at activation and no member grants it to a chosen role (owed).
8. On the member-built Visit -> Equipment role, Visit "Order A" holds and confirms U-7; Visit "Order B"'s overlapping hold is `booking.noLongerAvailable` (C1, P).
9. Q6 holds, more strictly than §8 assumed: on main the assistant can plan none of Hold (nested `interval`), Confirm or Cancel (no child-read coverage for tenant booking operations); without a person's server-issued grant the gateway refuses Confirm and Cancel; with it the person confirms (E2).
10. A drafted slot change set (BS01, rental) stays unpublished through draft and approval until a person activates it, then holds a unit through the released command (E1). BS01-BS05 are eval cases (one per business), scored by `runBuildCase`.
11. Test D S13 flips to accepted (truck role on the rental order, compiled in the sandbox); RENTAL-CUSTOMIZE-GAPS.md row S13 updated (D1).

## Fix round 1 (review VERDICT: FIX; orchestrator rulings and amendment `reviews/BOOKING-SLOT-1-orchestrator-amendment.md`)
- D1: later roles check the stored availability rows by what matters (claim 3). U `field added between two roles: the later role still books the resource` (Serial number added to Equipment between two roles; applies and compiles); control `booking-slot-field-between-roles`. New fields do not appear in the availability list in this slice (asserted). No PG twin: it needs a second release and world, not cheap; the member is pure and U compiles the result.
- D2: unit `booking.commitment/v1` commands are skipped by the record-page binding beside exact sets (`surface-contract.ts`), permanently (amendment 2): Tasks read the operation catalog, not the page's command list. P asserts no Visit surface binds Hold/Confirm/Cancel Equipment; control `booking-slot-no-bare-unit-buttons` (red locally: nine bare bindings). The "no in-app control" wording is now true (step 5).
- D3, N4, N5: claim 6/7 and preview reworded; the minted permission's own label; the golden keeps main's hand-written "Equipment read" (unchanged, no golden commit) and the test lists `label` as the one allowed key for that row.
- N6 (P, member-built role): Confirm with the pre-Confirm revision -> `booking.staleRevision`; Order B's Cancel of Order A's booking -> `booking.endpointUnavailable`, A unchanged (confirmed, revision 2); Confirm after the hold's deadline (test clock +1 day) -> `booking.closed`, the hold reads `cancelled`.
- N8: E2 retitled to what it asserts. N11: per amendment 1 no state key is reserved in the role's choices (the key added in 49df37d30 is removed in the next code commit; slot revisions are as built); state choice is the separate rule member `limitBookingStates`. N12: claim 8 names the Visit records P uses. N13: a resource made bookable earlier with another hold and no role now reads "{Resource} is already bookable, but this role does not match how it was made bookable." (new cause `resourceMismatch`); the drafter still cannot pick the earlier hold: it reads the catalog, where a resource declared alone writes nothing (chain-aware drafting owed).

## Fix round 2 (confirming review VERDICT: FIX, `reviews/BOOKING-SLOT-1-confirm.md`; orchestrator rulings)
- DEFECT 1 (commit 0ee050c2a): `apply/lifecycle.ts` adds the state column only to plain q0 queries without a read model (as `apply/field.ts` does); skip, no rename. U `lifecycle declared on a booked resource still compiles` (role, then lifecycle; applies, compiles, availability list has no state column), U `role declared after a lifecycle on the resource compiles, and the availability list is what the first role check expects` (lifecycle, first role, second role; one list, compiles), U `lifecycle declared on the owner type after a role compiles` (not a distinct path in slice 1: the owner has no minted query yet; the same test must cover the owner's second get in BOOKING-SLOT-UI). Control `booking-slot-lifecycle-skips-read-models` (red locally and in CI).
- NOTE 2: the later-role check also compares source entity, query type, company scope and its parameters. U `permission resource changed: a later role is refused`, U `company scope removed: a later role is refused`; control `booking-slot-later-role-company-scope` (loosens the scope and parameter comparisons; red locally and in CI).
- NOTE 4, stated plainly: the oracle test (golden comparison) got a one-key `label` override for the permission `custom_equipment_availability` in the same commit as the code, not a separate commit; the golden file did not change.
- NOTE 6 N13 stays owed (the refusal tells the owner nothing to do and is filed as repairable; chain-aware drafting or a non-repairable code).
- NOTE 8c owed for BOOKING-SLOT-UI: `booking.endpointUnavailable` needs its own Confirm/Cancel sentence in design section 3.5, or the kernel a distinct code; the kernel is not changed here. BOOKING-SLOT-UI's owner bookings read copies the NOTE 2 comparison list.
- Merge of origin/main (merge 80fc7bdc9, main parent 3be185b47): one conflict, `package.json` (test scripts), taken from main and the packet's three edits re-applied by hand (test:agent exclusive lease, booking-slot-assistant and customization-booking-slot added).
- Gates: tsc, eslint, prettier clean; U 15/15 locally. CI at 0ee050c2a: controls, all 7 killed as declared https://github.com/rainerp-com/2rain-greenfield/actions/runs/47645223541; files (U, P, BS) green https://github.com/rainerp-com/2rain-greenfield/actions/runs/47645226143; full green https://github.com/rainerp-com/2rain-greenfield/actions/runs/47645220649 (the `CI tier:` line; only this record changes after it).

## Decisions
- Slot retirement does NOT ship in slice 1 (charter note 4): retirement lands in slice 2 with the anchor-retire guard (C5), C6 and C9. Resource retirement ships (only while no role books it). Drafter retire actions deferred.
- The "resource alone" sentence is shown in the Customize change list (`customize-screen.ts` describe); the release diff of a resource alone is empty by design (§3.1).
- `steward: null` is in slot choices so slice 2 moves no slot revision; no booking timing is hard-coded (no precondition, no lifecycle state): each business decides when to book.
- holdId rename (note 5): revisions computed from `holdId`; no stored literal existed. Upgrade replay admits both kinds; RETIRED_TARGET names a retired owner update or resource read.
- Grant: the minted permission is an ordinary tenant permission bound by `customPermissionBindings`; no grant writer added. Q2: §11.3 carries the two lapse sentences. BS01's "unit marked Down" half moves to slice 2 (S12b).
- `test:agent` takes the exclusive test lease (E2 stands up ephemeral PostgreSQL). Shards: P postgres-54, BS postgres-52, both under budget.

## Controls (`test/evidence/BOOKING-SLOT-1.expected-red.json`; all target TS, CLASSIFIED stays 575)
- `booking-slot-owner-company` -> C2; `booking-slot-no-wider-grant` (minted action `update`) -> C3; `booking-slot-resource-writes-nothing` -> C15.
- Fix round 1: `booking-slot-field-between-roles` (byte equality restored) -> D1 U; `booking-slot-no-bare-unit-buttons` (unit exclusion removed) -> D2 P.

## Gates
- Build: full CI green at 55342da1c (run 47622584873); files and controls at 5f1f3b069 (runs 47618915334, 47618917030).
- Fix round 1, local: tsc, eslint, prettier; U 10/10; P green (Docker, both new controls red locally); rental-customize-discovery, customization-upgrade, ai-draft-gates, customize-screen, dispatch-exact-set 152/152; architecture expected-red-live-target, repository-hygiene, test-reachability 46/46; full unit suite 1060/1060. Local integration: three billing digest tests (billing-booking-possession, billing-rules) differ on this sandbox (Node 22.23.5, not the pinned 22.22.2); they import nothing this packet touches; full CI decides. Preflight: all steps but lock-observability (sandbox root, as before). CI at 49df37d30: files (U, P, E1 slot and rules, E2) green https://github.com/rainerp-com/2rain-greenfield/actions/runs/47630601296; controls 5 of 5 killed as declared https://github.com/rainerp-com/2rain-greenfield/actions/runs/47630602976; full green at 151459cbb (the `CI tier:` line; later commits are record text only); an earlier full at f87454cb7 (run 47632341884) was red only on shard 57, the main-side rental-journey clock bug fixed by #199 and merged here.

## Test it yourself
1. `node --import tsx --test test/unit/customization-booking-slot.test.ts` (10 tests, ~1 min).
2. `corepack pnpm dev`, open Customize, add record types "Equipment" (Name, Status: Ready/Down) and "Rental order" (Name), each "Each record belongs to one company" (the form defaults to shared, which booking refuses); activate.
3. Ask: "Each rental order books one equipment unit." Read the preview (claim 6). Approve, activate. Add a field to Equipment, then ask "Each rental order also books a spare equipment unit": it is drafted and applies.
4. Open a Rental order record: no Hold/Confirm/Cancel buttons (a plain button cannot carry the unit, hours or booking; the Tasks come with BOOKING-SLOT-UI). Run the bookings scripted: `node --import tsx --test test/postgres/booking-slot-customize.test.ts` (Docker, ~3 min).
5. Add a record type "Pickup" shared by every company and ask "Each pickup books one equipment unit": refused "Pickup must belong to one company to book resources; types shared by every company cannot." with its ID.

## Owed
- BOOKING-SLOT-UI: the record-page task form (pick unit and hours, Hold; Confirm/Cancel act on the order's current booking), then assistant support (nested `interval` in `session.ts` #planStep; child-read coverage in `domain/src/app/capability-children.ts`). When it flattens Hold's arguments the assistant could Hold on plan approval alone (Hold is confirmation `none`): that packet decides Hold's confirmation per the owner rule (a person confirms the assistant's booking actions).
- An availability view; a Customize member to grant a permission to a chosen staff role (no member edits `staffRoles` today); booking state choice = `limitBookingStates` (BOOKING-SLOT-UI), owner-chosen.
- The new-record-type form defaults to "Shared across companies" (`customize-screen.ts` ~:868), which this member refuses.
- Slice 2: blocks ("a unit marked Down cannot be booked"), slot retirement with C5/C6/C9, tracked Start/Return, ChangeInterval, party resource (C16), class bridge. Drafter: chain-aware lookup of a resource declared earlier without a role (N13). Two roles may share one label (two identical tasks), to settle with the task form.
- QUOTE-LAPSE-CANCEL (Q2). Live (model) eval of BS01-BS05 (scripted only here).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "BOOKING-SLOT-1",
  "base": "3ce189bc53aab43b281a3cd6a57f2f065d27743c", "head": "0ee050c2ad34453c423ba2e7b910be33993f531e",
  "changedPaths": [
    "apps/web/src/customize-screen.ts", "apps/web/src/surface-contract.ts", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts",
    "packages/customization/src/apply.ts", "packages/customization/src/apply/lifecycle.ts", "packages/customization/src/apply/booking-slot.ts", "packages/customization/src/apply/shared.ts",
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
