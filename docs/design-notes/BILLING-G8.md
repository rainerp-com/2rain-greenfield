# BILLING-G8: time and metered use on one billing plan

Gap G8 (gap discovery, rental step 5): one plan on one enrollment rates a time component and a meter together, for example rent per day plus engine hours over an allowance. Today the compiler refuses it twice (`compiler/src/billing.ts`). A `periodMeter` source refuses any time component, and a meter refuses any other source. Probes B4 and B4h keep a meter under `agreedInterval` and have no reading source at all. The calculator already rates a meter beside time from `evidence.usage`. So the gap is the reading source, its admission, and attribution of readings to meter periods.

## The general form (rule 17)

(a) **What it really is.** A plan's interval or service-use source can carry **cumulative meter readings** of one or more streams. Each component keeps its own timing and proration:
- time follows its own timing (advance or arrears);
- each meter follows its allowance basis, in arrears.

Readings become usage by one rule, in the domain, for any provider:

- **Possession attributes readings.** Possession is each use leg minus pauses, never a held interval. Legs stay apart even where they adjoin, because a swap changes the counter. Neither an advance floor nor a held term is possession. The allowance is a different matter: it follows billed time (ruling below).
- **Segments.** Consecutive readings of a stream form segments. A segment's increase belongs to a meter period only when the segment meets exactly one piece of possession, inside the period, with no pause or between-leg time. The only idle time a segment may hold is before the first pickup or after the last return. A segment without possession is not use and is dropped (design read findings 1 and 2).
  - Any other segment leaves its periods **pending**: they need a boundary reading.
  - So does possession not covered by readings (no baseline, or no reading yet after it).
- **Refusals.** The quote refuses on:
  - a reading that decreases, or two readings at one instant;
  - a reading after the review instant;
  - readings beside usage entries for the stream;
  - readings against more than one commercial unit (finding 4).
- **Pending is visible and blocks nothing else.** A pending period has no line. The review lists it in `pendingReadings` (component, period) and still bills time and fees. A later review rates the period once its readings exist (reviews are stateless; the occurrence id is per period, so it is never billed twice).

(b) **What uses it unchanged.** Any plan with an interval or service-use source: rent plus engine hours (rentals), a leased copier's page count (office services), a vehicle lease's kilometres (fleet), a generator's run hours (field service), a storage unit's kWh (logistics).

The same attribution rule serves a future reading log provider unchanged.

(c) **Deliberately narrower.**
- **Readings come from the billed record.** The first provider is declared reading/instant field pairs on the billed record (out, checkpoints, in). The binding is `bindings.meterReadings: [{streamId, unit, readings: [{readingFieldId, instantFieldId}]}]`, with 1 to 16 pairs. A reading log (child records) needs a list query that can attest completeness, which no list does today. A pair with either value empty is not a reading yet.
- **`periodMeter` keeps refusing time.** It is a one-record-per-cycle form. Time plus meter uses `meterReadings`.
- **A billed-period allowance still refuses advance time.** It would earn allowance on floor blocks that have not elapsed. Under advance time use `perCycle` or `perPricingWindow`.

## Owner rulings, applied per component

- **Minimum term and opened cycles** apply to time only, as today.
- **Held time** falls due at the return, as today. It earns no meter allowance (see below).
- **An overrun** is billed once, on time's line.
- **The meter's floor** is its own: overage = max(0, usage - allowance) x rate, never below zero.
- **Amount discounts on a meter** stay refused unless `perCycle`.

**Ruled (orchestrator, delegated, 2026-11-28): the allowance follows BILLED time, not possession.** The allowance is part of what the rent buys, so overage is never charged on hours inside time already paid for. It accrues with the time the rent bills:
- including the advance floor of an opened cycle that is kept whole, and held time that falls due at the return;
- never beyond it.

Agreed 10 days, returned on day 8: rent bills 10 days, so the allowance is 80 h (56 + 24), not 64 h. Without a time component, the allowance follows actual coverage, as before.

## Worked numbers

CAD 30 a day, weekly invoices (`fixedDays 7`), agreed 10 days. Service use with `earlyReturn: actualEnd`, returned on day 8. Meter `hours` (h), 12.00 an hour over. Readings: 1000.0 at pickup (day 0), 1060.0 at day 7, 1075.0 at the return (day 8). Total use is 75 h.

**A. Advance time, `perCycle` meter, 56 h a cycle, activeCoverage (8 h a day).**

| Review | Time (cumulative line) | Meter |
| --- | --- | --- |
| Day 0 (advance only) | 210.00 | none (no closed cycle) |
| Day 7 | 300.00, floor to the agreed end of day 10 | cycle [0,7): use 60, allowance 56, overage 4 h, 48.00 |
| Day 8, return | 300.00 (kept whole) | [0,7) 48.00 (same occurrence); [7,8): use 15, allowance 56 x 3/7 = 24 (billed days 7 to 10), no overage |

The total is 300 + 48 = 348.00. The allowance is 80 h. Overage is 4 h, all of it in cycle one: unused allowance expires with its cycle. Without the day-7 reading, the segment [0,8) crosses the day-7 boundary, so both cycles are pending: no meter line, and time is still 300.00.

**B. Arrears time, `perBilledPeriod` 8 h a day (default month windows).**

| Review | Time | Meter |
| --- | --- | --- |
| Day 7 | 210.00 | none (the window is still open) |
| Day 8, return | 240.00 | window [0,8), closed at the return: use 75, allowance 8 day blocks x 8 = 64, overage 11 h, 132.00 |

The total is 372.00. Arrears time bills 8 days, so the allowance is 64 h, the billed time. It needs only the out and in readings: the day-7 reading is optional here.

## Double counting and the wrong cycle

- **A boundary reading** is the end of one segment and the start of the next, so each increase is counted once. Line identities stay `['meter', periodStart]`.
- **A crossing segment is never split pro rata.** Its periods wait for a reading.
- **Advance-only reviews** rate no meter.
- **The time line** does not depend on meter evidence. Tests pin it byte for byte with and without the meter.

## Admission, reader and versions

- **Compiler.** A meter is admitted beside an `agreedInterval` or service-use source when `meterReadings` declares its stream and unit. Each declaration is used by a meter, and its fields are distinct. Reading fields are quantity fields in the unit (scale <= 9, at most 18 integer digits). Instant fields are date-times. All of them are selected by the evidence query. Otherwise the plan refuses as `BILLING_METER_SOURCE_REQUIRED`. `meterReadings` beside `periodMeter` refuses at parse.
- **Reader.** Rung 64 (`BILLING_METER_READINGS_READER`, reserved) for any plan that declares `meterReadings`. Older readers strict-parse the key and refuse by name. Rule 21: no preceding-binary proof; a FIRST-TENANT-OWED row is added.
- **Calculation version.** No bump. No existing plan declares the key, and billed-time allowance and possession apply only beside readings, so the usage-entry path is byte for byte unchanged (finding 5).
- **Rule 12.** The drafter input is generated from the member schema, so no new member is needed. No eval case is added (no live AI spend).

## Tests (billing-rules, no PostgreSQL)

1. Table A and table B, review by review.
2. Day-7 reading absent: both cycles pending, time unchanged.
3. Time line identical with and without the meter.
4. Refusals:
   - a reading that decreases;
   - a duplicate instant;
   - a pause inside a segment;
   - readings beside usage entries;
   - `meterReadings` beside `periodMeter`;
   - a stream that no meter uses;
   - the compiler field rules.
5. The ruling: the 10-day/day-8 case earns 80 h; a held term earns its held days.
6. Reader 64 floor, the release mismatch, and existing pins unchanged.

7. N1 (targeted review, non-blocking) fixed: `met.length !== 1` restored in `periodUsage` (meter-readings.ts) so a segment met by more than one possession piece pends instead of being rated against one allowance.
