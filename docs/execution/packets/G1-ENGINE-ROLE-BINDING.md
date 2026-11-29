# G1-ENGINE-ROLE-BINDING · An engine role binds to a link, a logical date-time, and a header field through the parent

Status: built in build mode (rule 24). It is Critical because it touches money (billing's binding). The skeleton came first, then ONE Mythos design read (`/home/rvham/2rain-missions/G1-ENGINE-ROLE-BINDING-design-read.result.txt`: PROCEED, four findings, all applied), then the widening. Branch `packet/G1-ENGINE-ROLE-BINDING`, cut from `origin/main` 53215fe04 (TRAIN-AA). Surface reader rung 60 (`BILLING_ROLE_SOURCE_READER`, claimed in NUMBER-RESERVATIONS.md). No migration. Owner question 1 of GAP-DISCOVERY ("can customer-built record types be billed?") was answered YES by the orchestrator.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46210869781

**What changed.** Before G1, billing bound only a required TEXT customer code and RAW instants, and both had to sit on the billed record itself (GAP-DISCOVERY probes B4k/B4r, B4w/B4r, B4/B4l). Now one shared resolver decides where each engine role reads its value:
- **Resolver:** `packages/canonical-model/src/engine-role-source.ts` decides which source an ID names. `packages/postgres-provider/src/engine-role-reader.ts` reads it at runtime.
- **Link:** a required to-one link reads the linked record's ID. The ID comes from the billed record's own stored link, through the get's `relationTargets`.
- **Logical date-time:** an ADR-0087 field reads as its stored UTC instant, never its civil time. Its captured zone must equal the plan's zone, or the quote refuses with `BILLING_SOURCE_ZONE_MISMATCH`. A logical bound needs a canonical plan zone at compile time.
- **Header through the parent:** a value on the billed line's header is reached only through the line's one required parent-scoped relation. It is read by a `parent` get that the quote read model declares, under the caller's grants and the same company. The header's revision joins the quote's `sourceRevision`, and the explanation names the parent.

Billing is the first consumer (`packages/canonical-model/src/billing-role-sources.ts`):
- The customer is a required text field, or a required link that is not a parent-scoped relation.
- The currency is a required 3-character text.
- The start and end are instants, stored or logical.
- The quantity is as in B7.
- A period meter's reading instants may be logical too.

Plan bytes never change, because the IDs a plan already names are resolved by declaration. The compiled reads ride in the surface manifest as `billingRoleSources` ONLY when some role is not a plain stored value of the billed record. That raises the floor to 60. A release that reads every role as before keeps its bytes and its reader. The release loader recomputes the reads from the stored definition and refuses any difference (`BILLING_PLAN_MISMATCH`).

**Probes (GAP-DISCOVERY harness, rerun on this tree).**
- B4k (link) and B4w (logical date-time) now compile.
- A new isolating probe, B4p, compiles. It is B4l with its roles read from the header through the parent instead of copied onto the line.
- Every other rental and distributor result is byte-identical.
- B4 and B4h still refuse, and should:
  - they keep meter components under an agreed-interval source (G8: time plus meter);
  - their start and end are `date` fields, not instants (line date-times are G7).
- B4/B4l was never a one-clause pair; B4p is.

**Rule 16/17.**
- (a) Most general form: an engine role names one stable ID, resolved against the record type the engine binds to. The ID may be a stored field (logical date-times read as instants), a required to-one link (read as the linked record's ID), or either of those on the record's parent.
- (b) What uses it unchanged:
  - billing on any tenant record type: rental contracts, subscriptions, service contracts, room or desk bookings, clinic care plans, equipment hire lines;
  - the resolver itself is engine-neutral. Booking owners, open-item counterparties (already a required link) and line totals can call it as is, and G2 can declare a member as (sourceId, expected read).
- (c) What stays narrower, and why:
  - **One hop, through the parent-scoped relation only.** A reference link may reach another company's record or a shared record, and would need its own fence; that is G16.
  - **The link target is a stored ID.** An archived customer still keys a quote. This is no worse than free text was. BILLING s3b reads the customer through its own get.
  - **Meter readings are on the billed record only.** Line date-times stay refused (G7).
  - **No Customize member yet.** G2 will add one; the fixture declares the binding as data.

**Owed to BILLING s3b (design read finding 1).** A draft must fence on `sourceRevision` plus the parent record, never on `cursor` alone. The quote and the arrears review both name the parent so that it can.

**Controls.** `test/evidence/G1-ENGINE-ROLE-BINDING.expected-red.json` holds 6 silent-harm entries: link customer, instant not wall time, zone mismatch, parent revision, the loader's role reads, and an absent role field (added after the Mythos silent-harm review, verdict CLEAN, note a: a field the read did not return is refused, never read as null, because a null end means "no end" to an arrears plan). The first five killed on CI in evidence run 46188801262 at f5d166c39 and again at 8db5d0757 in run 46192089546. Four BILLING-1 controls were re-pointed at `billing-role-sources.ts`, where their checks moved. They were reproduced locally, and again in run 46184926825.

**Rule 21(c).** No preceding-binary proof was built. There is a FIRST-TENANT-OWED.md row for it.

**Test it yourself.** Read `test/postgres/engine-role-binding.test.ts`:
- A nine-day agreement (09:00 Edmonton) bills CAD 160 to Harbour on base prices. The same agreement linked to Ridge bills CAD 300 on Ridge's override. Company B bills CAD 200 on its own prices.
- An agreement typed in Toronto time is refused.
- A line bills CAD 160 to its agreement's customer. One more day on the agreement moves the line to CAD 190, and its source revision changes.
