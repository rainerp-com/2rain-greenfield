# X17-S4-DESIGN · Customize members for dispatch: resource-row calendar and booking set

Status: DESIGNED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48122845300

- Design: [`docs/design-notes/X17-S4.md`](../../design-notes/X17-S4.md). Design only, with no product code. Base
  `origin/main` `0d25576a1`, branch `packet/X17-S4-DESIGN`, design commit `000cec456`. Every cited `file:line` was
  checked against that base. Cloud design lane, 2026-12-08. No PR.
- Covers X17 slices 4a and 4b (`X17-DISPATCH.md:75-76`) and audit rows S31 and S14 (`RENTAL-CUSTOMIZE-GAPS.md:58`, `:40`).
  It details BOOKING-SLOT §3.4 and §3.5. Where they differ, this note wins (design §8).

## Claims

1. **S4a `addCalendarResourceRowsRevision`.** The member writes `calendarResourceRows` on a contextual Calendar under
   the owner List. It takes 1-20 declared unit roles, or one related interval. Per owner, it mints a booking-detail
   Q0 get behind the existing `<own>_bookings` grant. Per (owner, resource type), it mints the window Q2 behind
   `<res>_availability`. It targets readers 79/80 and `readDispatchPage` and adds no writer. It has 16 refusal
   sentences and a drafter entry.
2. **S4b `declareBookingSet`.** The member writes three `booking.exactSet/v1` roots and three distinct `update`
   permissions, as `exactSetDefinition` does. It targets the merged X17-S3 writer and adds no writer. Each verb
   requires human confirmation. A set takes 2-20 positions. One set is one patch, so a 20-position set fits after its
   slots are published in earlier change sets of 16 or fewer. It has 15 refusal sentences and a drafter entry.
   - A revision may add roles and never drop one.
   - On retire, Cancel stays active.
3. **Order finding.** The resources Task builds its pickers from a resource-rows view that covers every slot in the
   set (`surface-runtime.ts:5985-6003`). Without such a view, Hold fails on every press. So 4a lands before 4b. The set
   refuses with `noView`, and the view refuses `inUseBySet`. This corrects BOOKING-SLOT `:400-401`.
4. **Plain refusals with no writer change.** The Task maps the writer's reason code. After `noLongerAvailable`, it
   re-reads each chosen member's window under the viewer's own grants and names the role and resource that are
   now busy. It shows Busy only for a hidden owner (design §2.5, slice 4b.2).
5. No new reader rung, migration or Critical path. The floors are the existing exact-set, window and timeline constants.

## Gates

- Docs-only commit. CI quick tier is linked above. `scripts/check-records.sh` is covered by CI.

## Controls (silent harm, design §5)

- H1-H11 cover the following, each with one named control:
  - a role from another owner, misaligned members, or one permission covering two verbs;
  - a revision that drops a role, or a retire that strands Cancel;
  - a row from another owner, a window or detail under the wrong permission;
  - a refusal that leaks a hidden job;
  - a view retired under a set.
- H4 is the five-business oracle against `exactSetDefinition`.

## Test it yourself

- See design §6: one walkthrough per slice, each 10 minutes or less.
- 4a: publish the calendar from Customize, grant the two reads, follow R-204 on five rows, then revoke detail and see
  only Busy.
- 4b: publish the set, hold three resources on R-204, and watch R-205 be refused with "Truck: T-12 is no longer free".
  Then cancel the set.

## Decisions (one line each)

- Q1: a set requires a resource-row calendar for now. The alternative, pickers built from set bindings, is filed as a
  one-line follow-up.
- Q2: one grant (`See {Owner} bookings`) covers booking detail on both the calendar and the Task.
- Q3: a set can gain roles and never lose them. To shrink it, retire it and declare a new set.
- Q4: holding needs the set's Hold permission and Edit on the owner. Publishing creates no grant.
- Q5: the calendar shows every unit role by default.
- Q6: the My jobs worker filter is out of scope (LIST-FILTERS / X6-W5).

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-S4-DESIGN",
  "base": "0d25576a1a2c6053ecbfc1105a130c83186de70c",
  "head": "000cec4560393976c4bb854dfc9200e1efd8fe8c",
  "changedPaths": ["docs/design-notes/X17-S4.md"],
  "symbols": []
}
```
