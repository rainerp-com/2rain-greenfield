# X6 · Workers: a signed-in person is a record others link to

Design note, cloud lane, 2026-11-29, docs only, from `origin/main` 3a4a20f. Read: CROSS-BUSINESS-GAPS (X6, owner Q5),
SIGNIN-1 and SIGNIN-1-2a-fixes, ADR-0081 (staff sign-in), the party model (`packages/domain/src/party/definition.ts`:
`party`, `party_role` with kinds supplier/customer/salesperson, all `tenantShared` in `LEGAL_ENTITY_FAMILY_MAP_V1`).

**Owner answer ASSUMED (Q5 is OWNER-ONLY, a one-way door on identity):** worker is a role on the party; one worker
party per sign-in account and one account per worker party; a dated cost rate; server time and actor stamped at a
move; "me" filters views now, and row access comes later under its own ADR. If the owner overrides, §1 and §3 change.

**Most general form (rule 17).** "A party holding the worker role may be linked, by an administrator's confirmed act,
to exactly one staff account of the same tenant and environment; the server resolves the signed-in principal to that
party as `me`, stamps the instant and that party onto a record at a declared lifecycle move, and prices a worker's
time by the dated rate in force for the record's company." Unchanged users: technician on a work order (field repair,
handyman), driver on a delivery (logistics), fitter on a job (fabrication), mechanic on a rental unit's repair,
picker on a pick list (distribution). A salesperson (owner ruling E) is the same party shape without sign-in.

**Narrower on purpose (v1).** No contractor portal (X14); "me" is a filter, not security; no payroll, no overtime
rules; one rate per (worker, company, currency) at a time; no team or crew record (a later link).

## 1. Worker identity

- **Role.** Add-only option `worker` on `party_role_kind` (an enum option is add-only).
  The party stays `tenantShared`: one person may work for companies A and B of one tenant.
- **Link.** Platform table `staff_worker_links (tenant, environment, principal_id, party_id, linked_at, linked_by,
  unlinked_at)`; partial unique indexes on `(tenant, environment, principal_id)` and `(tenant, environment, party_id)`
  WHERE `unlinked_at IS NULL`. RLS forced, no grant; written only by a SECURITY DEFINER pair behind the gateway:
  `worker_link` / `worker_unlink`, humanRequired, permission `northstar.identity:permission.workers_administer`.
  The party must hold an active `worker` role (FOR SHARE). Never joined by email or display name (ADR-0081).
- **Liveness.** An account that is deactivated or in recovery cool-off keeps its link but resolves to no `me`
  (`worker.inactive`); a party whose worker role is inactive likewise. Unlink is kept as history, never deleted.

## 2. "me" in views (filter now)

- A view filter operand `{kind: 'me'}` against a to-one link whose target is the party type (or a type with a link to
  party via G16 later). The runtime resolves it per request from the session principal through the live link; no
  client value is accepted (an input carrying a party ID for `me` refuses `view.meIsServerBound`).
- No link: the view returns zero rows with the banner "You are not linked to a worker", never all rows.
- Disclosure: views using `me` carry "Filtered to you; others with access can see these records". Row access by
  `me` is a separate ADR (policy predicates over links; isolation review).

## 3. Stamped moves

- A lifecycle transition may declare `stamp: {atFieldId?, byFieldId?}`: a date-time field and a to-one link to party.
  Both become core-written: compile refuses an operation, import or Customize patch that writes them
  (`COMPILER_STAMP_FIELD_WRITABLE`), and the transition refuses a client value.
- **At** = the database transaction's `clock_timestamp()` read once at the move under the record lock, stored with
  offset; never the browser's. Order between moves is the record revision, never the stamp (WSL steps back ~2 s).
- **By** = the principal's live worker party; a move by an unlinked principal on a transition that declares `by`
  refuses `worker.notLinked` (the AI or a workflow acting has no worker: the declaration says `byRequired: false` to
  admit null, shown as "system").

## 4. Dated cost rate

- Platform-owned type `worker_cost_rate (company, party, currency, effective_from date, rate per hour as exact decimal
  at the currency's exponent)`; entity-owned (company), so A and B price one person differently. Exclusion: no two
  rows of one (company, party, currency) with the same `effective_from`; the rate in force at date D is the latest
  `effective_from <= D`. Rows are append-only; a correction is a new row.
- **Use freezes.** A time entry (any record with worker, company, duration, date) that declares `costedBy` stores
  `cost = round_half_even(hours x rate)` once, at its approval move, with the rate row ID. A rate row added later with
  an earlier date does not reprice it; a reprice is an explicit operation that writes a new revision, shown.

## 5. Silent-harm risks (one discriminating red each)

1. **Wrong person.** Two parties "J. Smith" (rates 42.00 and 28.00). A link by name puts 160 h/month on the wrong one:
   2,240.00 of job cost misstated a month, and the wrong tech's name on 60 warranty sign-offs. Reds: link only by
   party ID through the confirmed operation; a second live link of either side refuses (both unique indexes).
2. **Forged stamp.** A client sends `completedAt` two days earlier and `completedBy` another tech; an SLA met on paper,
   a warranty signed by someone absent. Red: a client value for a stamp field refuses; the stored value equals the
   server's.
3. **Retroactive rate.** On 15 March a rate rise 35.00 to 40.00 is entered effective 1 January; 480 h of Q1 jobs
   already invoiced at cost-plus are recosted +2,400.00 silently. Red: an approved entry's cost and rate row ID are
   unchanged after the back-dated row.
4. **Crossed company.** A worker shared by A (38.00) and B (31.00); a B job costed at A's rate overstates B by 7.00/h.
   Red: the lookup is keyed by the time entry's stored company, with a caller scoped to A and B.
5. **"me" read as access.** A tech's "my jobs" page treated as restriction; a URL edit shows all customers' jobs. Not
   a harm X6 creates (grants govern reads) but a false belief; reds: the disclosure renders, the drafter refuses
   "only let techs see their own jobs" as a `me` filter and names the later ADR.
6. **Stale principal.** A recovered account during its 24 h cool-off stamps approvals as a worker. Red: cool-off and
   deactivation resolve `me` to none and refuse a `by` stamp.

## 6. Build slices (lane I, design read first; Critical: identity)

| Slice | What the business gets | Numbers | Depends on |
| --- | --- | --- | --- |
| 1 · Worker role and link | Admin links a sign-in to a worker party; "Linked to" on the party page | migration (link table, definers); no rung (enum option add-only) | SIGNIN-1 on main; owner Q5 |
| 2 · "me" filters | "My jobs", "My deliveries" views | surface reader rung provisional next free | slice 1 |
| 3 · Stamped moves | "Completed at / by" written by the server at a move | operation reader rung if the stamp key is new | slice 1; LINE-ROWS-1 for line moves |
| 4 · Dated cost rate | Rates per company; time entries costed and frozen at approval | migration (rate type); derived lookup | X7 (date maths), X12 |
| 5 · Customize members | `addWorkerStamp`, `addMeFilter`, `declareTimeCosting`; drafter text; evals incl. negatives above | no rung if gated | G2 registry |

## Questions for the design read

1. Owner Q5 is assumed; is a 1:1 link the right v1 door, given a person with two accounts (two environments) maps to
   one party per environment, never across?
2. Stamp time: `clock_timestamp()` at the move (proposed) or the transaction's `now()`? Both are server time; the
   former orders better inside one long transaction.
3. Should the link table live with identity (platform) or as a link field on the party (tenant data, auditable as a
   change document)? Proposed: platform, because a tenant data write must never mint authority.
4. Is freezing cost at the time entry's approval move right for job costing, or at the job's close?
5. Does a workflow or the in-app AI acting "on behalf of" a person stamp that person (proposed: no; `by` is the
   approving human only when the grant names one, else null shown as "system")?
