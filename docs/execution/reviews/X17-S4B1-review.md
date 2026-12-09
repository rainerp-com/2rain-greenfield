**FIX** — one production defect (item 1); the set-writer path, person gate, lineage rules and mechanics hold.

Reviewed `7bca45376..351d72666` from archives. Nothing was edited, committed, pushed or run locally; findings are from reading the cited lines, plus `gh` for the CI runs.

## Production

1. **The three set permissions are offered as the owner's edit permission, so the next role on that owner cannot be drafted, or is bound to a set permission.**
   - `packages/customization/src/booking-set.ts:569-574` adds three active `action: 'update'` permissions on the owner.
   - `packages/customization/src/booking-class.ts:129-131` offers every active update permission on a type as `writes`, and nothing in this diff filters the new ones.
   - `packages/customization/src/booking-slot.ts:484-490` throws unless exactly one is offered; `:872` accepts any offered one at apply.
   - **Scenario A:** publish "Delivery crew" (Truck + Technician), then ask for a Helper role so the crew can gain it, which is the owner-ruled `addRoles` path. The drafter throws `Choose one offered update permission for northstar.app:entity.custom_delivery_work_order`.
   - **Scenario B:** the drafter names one of the four unlabelled IDs. If it picks `…_crew_set_hold`, apply and the compiler accept it. The new role's Hold (no person), Confirm, Cancel and Change hours are then guarded by "Hold Delivery crew" instead of Edit Delivery work order.
   - **Precedent:** `bindRatePlan` already leaves a second update copy (`…_billing_publish`, `apply/billing-binding.ts:382-391`) on a billed type, so the same throw exists there on `main`. No test or eval passes `writePermission` in a draft. This diff extends it to every set owner.
   - **Why production:** it is amendment 2's defect (H15) on the write side, which the design read classed as production harm. If you treat the `bindRatePlan` case as accepted behaviour, this drops to a filed gap and the verdict is MERGE.
   - **Fix:** exclude permissions that guard an exact-set root from `writes`, and add a unit test "role after a set sees one owner edit permission" with a control. `setFixture` declares Helper before the set, so no test reaches this today.

## Checked and holding

- **Partial set, second writer:** no migration or writer change. Roots equal the S3 fixture roots by whole-row equality for five businesses (H4).
- **Person on every door:** roots are written `humanRequired` after the member spread (`booking-set.ts:602-607`). The compiler (`booking.ts:575`) and writer (`0126:335-339`) re-check it on every channel.
- **Other company:** `ownerShared` plus the writer's company checks, unchanged.
- **Positions on revision or replay:** drop and exact-prefix checks at `booking-set.ts:504-522`; slot revisions pinned; `setId` comes from owner and key only. Confirm and Cancel follow the pin stored at Hold.
- **Slot swapped under a set:** a slot cannot be redeclared (`booking-slot.ts:813-817`), and retiring a resource is refused while roles exist.
- **Cancel stranded:** retire leaves Cancel active, `inUseBySet` counts it, and a retired set cannot be revised in apply or the drafter.
- **Eligibility and blocks:** the eligibility trigger matches the stored member binding (`0091:28-33`, `:135`), which the writer stores per member (`0126:377-381`). Blocks are read per resource type (`0131:14-35`). Roots are stripped and excluded as anchors.
- **Hold gate:** every verb waits for the usage read (`surface-runtime.ts:5968-5976`). The PostgreSQL test asserts Hold is absent after revoking See Delivery work order bookings.
- **Refused apply:** returns no `authored`; replay works on a trial copy.
- **Registrations:** every site naming the rows kind has the set sibling, except the superseded-revision lists, which a set does not need.
- **S4A nit 2:** `inUseBySet` now names "Delivery crew", asserted in the unit test.

## Nits

1. No test holds an ineligible resource through the set; the served tests cover blocks only.
2. `x17-s4b1-h5-drops-role` is killed by a sentence swap, because the prefix check still refuses the dropped middle role. Dropping the trailing role, which only `lost` catches, has no test.
3. H2, H3 and H13 go red in fixture setup or the drafter (kill texts are the final-gate sentence and "Choose an existing booking set"), so their named assertions never run.
4. The Hold gate has a served assertion but no expected-red control.
5. H6 lost "and replay": the upgrade fixture replays the declare patch, not the retire. The unit lineage test covers retire through `applyCustomizationPatches` only.
6. The evidence run is at `7d2570ca9`; `b36d0d323` later changed the served helpers under the H6 control. No production file or manifest line changed since.
7. `release.applications.length > 0` (`customization-booking-set.test.ts:98`) is vacuous, because the prior lineage is already non-empty. Assert previous + 1, as `composed-application-suite.ts:5651` does; 4A has the same line.
8. A revision's preview does not restate grants. A set that gains a new resource type needs See {Resource} and its availability, or Hold fails for that person.
9. `noView` on `addRoles` says "Add a calendar…", while ruling Q5 says revise the existing one.
10. The unit test header lists the controls without H13.
11. `bookingRuleTargets` no longer offers roots, so a recorded block patch anchored on a hand-built root would refuse on replay. Fixture-only today.
12. The block test filled 256 MB at three lineage entries (log: sqlstate 53100); the preset's comment says 6-8. Worth one line in the record.

## Mechanics

- **Line 4:** run 48193440871 is a success on `b36d0d323`, 98 jobs, with Unit, Architecture and shards 66, 72, 73 green. `351d72666` adds only the record.
- **No line** is exactly `CI tier: pending quick|full`.
- **Controls:** 12/12 green in run 48188017279, and every `original` string still resolves at head (the H11 one exactly once). Kill reasons are as stated, subject to nits 2, 3 and 6.
- **test:unit order:** `customization-booking-set` follows `customization-resource-rows` in `package.json` and `reachability-producers.ts`; the hygiene list is alphabetical.
- **Shard 73:** present in the `ci.yml` matrix and step, `package.json`, `run-matrix.sh`, and the hygiene, lock-observability, reachability and producers lists. Files run in 73 (`booking-set-customize`), 72 (`-retire`) and 66 (`-blocks`).
- **UUIDs:** I found no written rule, so I read this as "no hard-coded UUID literals". There are none in the diff; record IDs come from `randomUUID()`, as in `dispatch-journey.ts`.
- **Lineage:** `nextPlatformRelease` appends exactly one compile to the prior lineage by construction, but the test does not assert it (nit 7).

An earlier draft of this review is at `/tmp/claude-1000/-tmp-claude-1000-mythos-work/6167116c-53d7-4a3f-8e9a-a4d6024a32b1/scratchpad/X17-S4B1-review.md`; it predates the `bindRatePlan` precedent and nits 3 and 7, so this reply supersedes it.
