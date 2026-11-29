# X18 · Match available resources to stored work requirements

A booking hold declaration can match a work record to its candidate. For a unit
or pool the candidate is the target. For a G19 class it is each member unit.
A technician's skill, a room type, a truck's zone and a machine qualification use
these same comparisons in availability, class selection and named admission.

Declare one condition on the slot's hold operation. Name one or more selected
work fields and one selected candidate field. A nonempty stored value must
match at least one work field exactly. A child variant names a released list
and its relation to the candidate. Any live matching row can satisfy it.
Use compatible stored scalar types and release-selected columns and permissions.
The request supplies the hold operation and work record ID for availability.
Values, SQL names, grants and companies come from the pinned release and records.

BOOKING-2 remains the authority for occupancy and X20 blocks. Join eligibility
in PostgreSQL on the same snapshot. Check the work read and candidate reads in
their stored scopes before returning an offer. A shared resource may serve work
in the reader's company. Another company's linked row cannot qualify it.
G19's whole-window search uses each claim's own eligible members. The proposed
work restricts only the proposed places, so two jobs may need different units.

For required direct comparisons the writer reads the owner and named candidate
after the existing ordered endpoint locks. Confirm, handover and increases in
planned occupancy recheck the current condition. Refusal is atomic and names
`booking.resourceIneligible`. Release and factual recovery remain available.
For required class demand the endpoint lock set includes members and work behind
live promises in the affected classes, in the existing tree order under the
diary lock. A waiting writer sees committed edits. Later edits can make a
promise short. Speculative assignment rechecks the selected unit under lock.

Child rows can be inserted, moved or archived independently. A candidate lock
cannot freeze that set. Child matching is an advisory offer and auto-selection
filter. The compiler refuses a required child condition. A named assignment
can enforce a required condition when the qualification lives on its own row.

Migration 0086. Operation reader 18 gates the declaration and pointer write.
Availability uses query reader 10. Declarations without eligibility retain their
reader floors. One-hop relations and exact scalar comparisons keep evaluation
bounded in shape. Customize authoring and its AI drafting cases are the next slice.
