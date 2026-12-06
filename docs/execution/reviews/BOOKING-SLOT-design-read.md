# BOOKING-SLOT design read (Mythos, 2026-12-06)

```
VERDICT: PROCEED WITH AMENDMENTS
Read of origin/packet/BOOKING-SLOT-DESIGN (19520ec9d) against origin/main (034651109). "DN" = docs/design-notes/BOOKING-SLOT.md on the packet branch; other paths are origin/main.
The shape is right: it reuses the Booking capability operations, the Customize apply chain, compiler admission and the drafter; no parallel writer, no new SQL. Nothing below needs a redesign, but findings 1-5 would each fail at build time or mislead the builder, so amend the note before slice 1 starts.

FINDING 1 — A bookable resource declared without a slot cannot compile (a).
  DN:73 and DN:218 say a declaration with no slot is "inert" and only moves the query floor. packages/canonical-model/src/booking.ts:800 (`bound.length === 0`) refuses any availability query whose record type has no active booking operation.
  Scenario: owner publishes "Equipment is bookable" alone, or the agent splits resource and slot across two change sets (DN:167-168 tells it to for 20 positions). The first publish is refused by the compiler with a query ID.
  Amendment: the first slot mints the availability query and permission (the resource member only records choices), OR apply refuses a resource that has no slot in the same change set with a plain sentence. Drop "moves the floor to 8" from DN:218.

FINDING 2 — The byte-equal oracle is not byte-equal, and slice 1 makes it circular (f).
  DN:100 derives operation IDs `<owner>_<role>_<verb>`; DN:313 says "slot and operation IDs match the fixture literally". test/helpers/booking-rule-fixture.ts:19,127-130 uses `custom_reserve_equipment` / `custom_equipment_cancel`; test/helpers/dispatch-definition.ts:209-214 uses `slot.<job>_assignment_<i>` and `operation.<job>_<op>_<i>`. The fixture operations also carry no `label` or `precondition` (fixture :123-160) which DN:106-107 adds. The dispatch fixture has a pool slot (dispatch-definition.ts:25,251-261) and a block on every operation (:233-236); the member is unit-only.
  DN:262 rewrites `bookingRuleBase` to call the member while DN:283 (A1) compares the member to that same fixture: after the rewrite the test compares the member with itself.
  Amendment: freeze today's hand-written operations as a golden file before the rewrite; state the exact ID map (revision IDs AND operation IDs) and the added keys; say A2 excludes the pool slot. `holdId` is also used by test/unit/customization-upgrade.test.ts, test/postgres/dispatch-exact-set-serving.test.ts and test/agent/booking-rule-eval.ts: list them in the slice.

FINDING 3 — Copying an active block onto a new slot breaks retiring that block (b).
  DN:135-138 copies `resourceBlocks` onto the new slot's operations. packages/customization/src/booking-rules.ts:140 sorts operations by ID, :184 takes the first one carrying a block as "current", :393-401 builds the retire revision from that operation, and :464-467 refuses a retire whose revision differs from the declared one.
  Scenario: "Down" block declared on the Visit slot; later a Job slot is added for the same equipment (`custom_job_...` sorts before `custom_visit_...`). The owner asks to remove the Down block and is refused with a revision ID; the block can never be retired.
  Amendment: do not copy. db/migrations/0090_booking_resource_blocks.sql:7-10 already resolves the block per resource from any active operation, and booking.ts:445-479 does not require every operation to carry it. Keep C4 as the regression test; add "retire block after second slot" as a test.

FINDING 4 — Retirement contradicts itself (b).
  DN:197-198 says retired slots replay "by identity only" like classes; that path writes nothing (packages/customization/src/booking-class.ts:243, booking-rules.ts:473). DN:201-203 says Cancel and Return stay active after retirement. Both cannot hold, and C6 (DN:291) depends on the second.
  Related: a resource-rows diary query needs an ACTIVE hold (booking.ts:748-758), so retiring a slot that a published calendar shows fails compile; DN:187 guards blocks and sets but not views.
  Amendment: state that a retired slot is replayed in full with hold/confirm/changeInterval/start written `lifecycle: 'retired'` and cancel/return active, that its contract checks still run on replay, and add "slot is a source of a resource-rows view" to the retire refusals.

FINDING 5 — First-party resources get IDs that are not tenant IDs (h).
  DN:63-68 mints `ns:permission.<resourceLocal>_availability`. DN:27 lists "Technician (party Worker)"; the party type is `northstar.app:entity.party`, so the mint is `permission.party_availability`. packages/customization/src/apply/shared.ts:44-47 treats only `custom_`-prefixed locals as tenant IDs and packages/customization/src/apply.ts:220-233 binds only those, so the permission gets no evaluator binding. Also the whole party type (customers included) becomes bookable.
  Amendment: always mint under a `custom_` stem (the precedent is booking-class.ts:72-74); tenant types keep the same IDs. Add a slice-2 test with party as the resource. Say plainly that the member cannot limit booking to Workers, or point to the eligibility member for it.

FINDING 6 — Wrong refusal code in the acceptance table (f).
  DN:206, DN:286 (C1) and DN:292 (C7) assert `booking.capacityTaken` for an overlapping Hold. db/migrations/0090_booking_resource_blocks.sql:492 returns `booking.noLongerAvailable` for everything except `start`. DN:272 itself says the screen shows "No longer available". Fix the three rows.

FINDING 7 — Refusals and preview are not plain language (d).
  DN:182 makes every refusal message a bare stable ID, with about eight causes per code. An owner who types an owner type that is not company-owned reads `northstar.app:entity.custom_visit`.
  The note also omits the registrations a new code needs: apply/shared.ts:14-15 (code list), authoring-rules.ts:26-31 (compile error until a rule sentence exists), postgres-provider/src/customization-service.ts:3683-3684 (repairable codes, or the agent cannot retry). DN:228 promises the preview lists "grant to…" lines; packages/customization/src/render.ts has no permission lines today and only block/eligibility sentences (:306-373).
  Amendment: one plain sentence per cause in DN §4 (ID appended), the three registrations, and preview sentences ("Rental order can book one Equipment in the role Equipment: adds Hold, Confirm, Cancel"; "New permission: …, granted to nobody") in slice 1 with a named test.

FINDING 8 — Silent on the assistant (c).
  DN:106 sets Hold to `confirmation: 'none'`. docs/design-notes/X17-DISPATCH.md:56 says the operating assistant must obtain confirmation for Hold. packages/operations-agent/src/catalog.ts:353-356 describes such an operation as "none beyond plan approval". The note should say which rule holds for an assistant-placed Hold and add one test through the real assistant; separately say that the Customize change that adds slots is approved by a person, not by the drafting agent.

FINDING 9 — One-way doors are not named for the owner (g). DN §11 flags only two. Add:
  (i) role key and slot ID are permanent and never reusable (DN:199-200, C9);
  (ii) scheduled vs tracked is fixed per slot, so DN:311 "re-declare as tracked" means a new role key and a new billing subject (booking.ts:1003,1031) once any tenant exists;
  (iii) hold time lives on the resource and is shared by every slot (booking.ts:673-677), so changing it means retiring every slot;
  (iv) whoever may edit the owner record may hold its resource (DN:224);
  (v) unit `each`, scale 0 is frozen in the schema (DN:51).

FINDING 10 — Slicing and numbering (e, f).
  Slice 3 (DN:264) flips nothing and has no red control: give it one (e.g. member output for a renamed business must still hold/confirm). C3's control (DN:288) mutates the steward, which only exists in slice 2: give slice 1 its own (mint availability with action `update` → red). Test D lives on the unmerged audit branch (DN:277): say which merges first. DN:214-218 hard-codes rung numbers 5/6/8/22/11/23/12/44/80/17; AGENTS.md:40-41 renumbers at merge, so cite the constant names (booking.ts:38,51,52,61; resource-timeline.ts:17) and mark numbers provisional. No migration is proposed, which is correct.

OWNER QUESTIONS (recommended answer)
 1. Must the record that does the booking be company-owned? Yes. None of the five businesses needs otherwise, and it keeps each booking in exactly one company.
 2. Default hold time 15 minutes, max 24 hours, one value per resource? Yes for now, but confirm rental does not need multi-day quote holds, because changing it later means retiring every slot of that resource.
 3. May anyone who can edit a job hold its unit, truck or person, with narrowing done afterwards? Yes; it matches every existing booking test. The preview must say so.
 4. Is "role names are permanent; a change is a new role" acceptable? Yes before the first tenant. Ask for a rename member only when a real business needs it.
 5. Rental order starts as scheduled in slice 1 and becomes tracked in slice 2 under a new role key? Yes while there is no tenant data; after that it is a one-way door.
 6. May the assistant place a short Hold after plan approval only, with Confirm and Cancel always needing a person's yes? Yes, provided the note states it and tests it (finding 8).
 7. Booking a named person means making the whole people/party type bookable. Acceptable for v1? Yes, with eligibility rules to narrow; otherwise use a tenant "Technician" type as the dispatch tests do.

WHAT I COULD NOT VERIFY
 - How the minted availability and steward permissions reach a user after activation ("publishing grants nothing", DN:223). If the owner is not granted them automatically, the slice-1 ten-minute walkthrough (DN:269-272) stops at Hold. Not traced in current-policy.ts.
 - That the party type has a plain Q0 get with an active read, so it would be offered as a resource at all.
 - Whether unit `each` suits possession billing by day for the rate-plan member (booking.ts:1034 requires the units to match); that member is a separate packet.
 - Slices 4 and 5 (set and resource-rows members) were read for fit only; `exactSetDefinition` (dispatch-definition.ts:346-443) and `calendar-revision.ts` were not compared line by line.
 - The audit's test file and ADR-0082 were not read. Nothing was run: no tests, no compile, no pnpm.
 - origin/main moved past the design's base ec5e1a62; the only differences are CI and test-harness files, none cited by the design.
```

## Orchestrator rulings (owner standing rule: take the recommended answer, report at end)
- Q1-Q7: the recommended answers above are accepted.
- Q2 caveat: hold time stays 15 min default / 24 h max per resource for slice 1, but the note must say how a rental quote that waits days for a customer decision keeps its unit (e.g. Confirm at quote acceptance, or a later longer-hold member), since changing hold time later means retiring every slot.
- Q6: the assistant may place a Hold after plan approval only; Confirm and Cancel always need a person's yes. State it and test it through the real assistant (finding 8).
- Findings 1-10 are binding amendments to the note before slice 1 starts.
