# G19-CLASS-RESERVATION — reserve places now and name their units later

CI tier: pending full

- Slice 1 changes Critical migration `0084_booking_class_reservation.sql` and uses operation reader 16. One unit belongs to one class at a time.
- A class promises a whole-window witness for each serviceable place. On moves, only previously short places of the same claim may be waived. Bounded search reports `booking.classSearchLimit`.
- A pin occupies its unit diary. Overdue possession blocks a new or extended pin. Historical checks resolve each handed-over unit against the parent use leg. Billing counts the parent quantity once.
- A recorded outage keeps its own interval through direct and in-use conflicts. Dispatch releases planned pins and marks unserviceable named or anonymous places from the solver witness. Availability reports conflicts and exhaustion.
- Outage changes check the affected owner's released write and read grants under endpoint and cursor locks. A single decision links each owner's history and separately scoped notification.
- Class availability checks each member's released detail and availability reads in its stored company. Segment capacity accounts for dedicated members. Replay checks the unit in the receipt before returning dispatch fields.
- Registration orders missing endpoints by entity and record before ordered diary locking. The release and class diary bind the member type. Quantity reductions retain the exact audit before-image.
- **Controls** cover the five original guarantees plus overdue pins, shortfall identity, overlapping outages, affected-owner writes, historical possession and member reads.
- **Test it yourself** with the four-file Evidence workflow or run `node --import tsx --test test/postgres/booking-class-reservation.test.ts` against the test PostgreSQL service. Expect the booking regressions to pass.
- **Fix round** covers review items 1–14. Production fixes span `73cdd7d95` through `14bad4fab`. At `bbd5dd940`, [all four PostgreSQL suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46244223659) and [all 11 controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46244226583) passed. [CI regenerated both schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46244022716) at the final migration revision.
- **Owed before first tenant** are the preceding-binary proof for rung 16 and the slice 2 Customize member, drafter and evaluation.
