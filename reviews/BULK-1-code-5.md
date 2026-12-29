Verdict: ACCEPT
cc67407b222a8dc76e2f9522736e7ba275b08b5c

Read: the difference f64a552fbc..cc67407b22 alone, with git, and the engine code it rests on. Nothing was run by me; times and test results are the lane's own.

**1. The dates are the ones the engine posts by.**
- Movement (adjustment, transfer): its effective moment. The engine takes that same field for the posting. It is required; an empty one is refused, and in a job it would go last.
- Count: the moment it was counted. Outside the books the engine posts at exactly that moment. It is required, and Review sets it. **In the books a count is posted on the day of the yes, not at that moment.** No job can post such a count today, so nothing goes wrong; the record should say it in half a sentence.
- Where it stands: in the stock engine's own list of its operations, not in the design. The job asks the engines and names no type. I accept the reason given: in the design it would change every fingerprint and need a new reader.
- "None that books something is left without a date" holds for what a list of records can be chosen from. The design also ships bookings on the company itself (bank, assets, between companies); those are not many records.

**2. One gap in what the record says (does not block, but the owner should hear it).** Two counts of one shelf, both read when 20 were expected, one piece missing. Posted with the later one first, outside the books, the piece is taken off twice and nobody is told: the engine adds up only what is dated up to the count. The lane found this and cured it **inside one job**. It is still so by hand and between two jobs, for instance Tuesday's count in the first job and Monday's in the second. The Limits only name a case that is refused.
Cure here, words alone: "Two counts of one shelf in two jobs, or by hand, the later one first: the difference is booked twice, without a word, in a company that does not keep its stock in the books." Then a packet of its own for the stock engine: a count is refused when a later one of that shelf and item is posted. The fault is older than this packet.

**3. My three small points stand as I meant them.**
- The index on `begun` fits the question that `bulk_job_take` asks.
- `noReview` now says "no longer in the state for this": true for posted, discarded and set back.
- "Has left" is asked again when the owner's list is shown. The worker asks the same one function, which nobody can call from outside.

**4. The 500 invoices.** The measure is there and says what it is: 39.0 s on 30 days, 36.7 and 39.3 s on one day, by hand, no test. That is about 17 invoices a day, which still go three beside each other. A different day for every invoice was not measured, so "no slower" holds for this case only.

**5. The bytes.** No release file and no design is changed, and the operations in the design carry nothing new. So a design that does not use this keeps its bytes, and published designs get the order at once.

The words need no further read. Not read: the other parts of the database picture, and BUILT-IN-OUT-1 beyond its list of operations and the two date fields.
