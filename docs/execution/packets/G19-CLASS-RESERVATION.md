# G19-CLASS-RESERVATION — reserve places now and name their units later

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46286796172

- Slice 1 changes Critical migration `0088_booking_class_reservation.sql` and uses operation reader 16. One unit belongs to one class at a time.
- A class promises a whole-window witness for each serviceable place. On moves, only previously short places of the same claim may be waived. Bounded search reports `booking.classSearchLimit`.
- A pin occupies its unit diary. Overdue possession blocks a new or extended pin. Historical checks resolve each handed-over unit against the parent use leg. Billing counts the parent quantity once.
- A recorded outage keeps its own interval through direct and in-use conflicts. Dispatch releases planned pins and marks unserviceable named or anonymous places from the solver witness. Availability reports conflicts and exhaustion.
- Outage changes check the affected owner's released write and read grants under endpoint and cursor locks. A single decision links each owner's history and separately scoped notification.
- Class availability checks each member's released detail and availability reads in its stored company. Segment capacity accounts for dedicated members. Replay checks the unit in the receipt before returning dispatch fields.
- Registration orders missing endpoints by entity and record before ordered diary locking. The release and class diary bind the member type. Quantity reductions retain the exact audit before-image.
- **Controls** cover the five original guarantees plus overdue pins, shortfall identity, overlapping outages, affected-owner writes, historical possession and member reads.
- **Reviews (Critical):** review FIX (Codex astra, `G19-s1-review.result.txt`, 13 defects) -> Codex fix `73cdd7d95`..`14bad4fab` -> Fable check FIX N1 (a denied owner rolled back the outage) -> `e42e54819` -> checks 2-3 FIX (held pin confirmable through an outage; 42702 key ambiguity; overdue overlap) -> `8e89b7743`, `5d5854a57` -> check 4: only a sub-ms guard-clock gap on past time, ruled NOTE by lead B and listed in FIRST-TENANT-OWED. Result files: `G19-s1-check{,2,3,4}.result.txt` in 2rain-missions.
- **Evidence at `5d5854a57`:** PG files (class, commitments, availability, serving) https://github.com/rainerp-com/2rain-greenfield/actions/runs/46247617556 green; controls (12) https://github.com/rainerp-com/2rain-greenfield/actions/runs/46247622054 green; snapshots https://github.com/rainerp-com/2rain-greenfield/actions/runs/46247612840.
- **Owed before first tenant:** preceding-binary proof for rung 16; the guard-clock gap (FIRST-TENANT-OWED). The slice 2 Customize member, drafter and eval follow on this branch.
