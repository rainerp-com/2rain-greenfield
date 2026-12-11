# INT-1a — The connection block's storage: one company's connections, links, work items, inbox, runs and subscriptions behind a tenant and company wall

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)

Tier Critical (`db/migrations/**`, RLS and grants). Branch `packet/INT-1a` from `origin/packet/TRAIN-3` `5ea65f0f`. Design: `docs/design-notes/INTEGRATIONS.md` §3, §5, §6 and its design read (`docs/execution/reviews/INTEGRATIONS-DESIGN-design-read.md`, amendments 1-7 and the orchestrator ruling) on `origin/packet/INTEGRATIONS-DESIGN`. Migrations **0141** (connection core) and **0142** (mapping storage, D2/D3, its own file so it can be withheld). PostgreSQL shard **postgres-77**, new file `test/postgres/connection-core.test.ts` (estimate 40 s; 5 s locally, two servers). No reader rung. No stop.

## Claims
1. 0141 adds fifteen tenant tables (`platform.connections`, `_history`, `connection_links`, `_runs`, `_items`, `_attempts`, `_item_actions`, `_inbox`, `_inbox_conflicts`, `_reconciliations`, `webhook_subscriptions`, `webhook_event_sources`, `connection_secret_slots`) and 0142 two (`connection_mappings`, `_mapping_confirmations`): forced RLS, no policy, no table grant to any login; append-only tables refuse UPDATE/DELETE; business rows refuse DELETE.
2. Every read and write is a SECURITY DEFINER function (31 granted, 9 internal) that takes tenant, environment and principal from the trusted context and names the company in every row predicate. A person needs a live membership covering the company (read) or `connector_configure` on `northstar.runtime:connector.connections` (manage); the new `north_star_connector_worker` login has no membership and acts only inside its trusted tenant.
3. Nothing changes for a business without a connection: against a database migrated to 0140, no existing trigger, policy, relation ACL, routine body or ACL, or role membership changes, and everything added is a connection object; no product writer grants the configure permission, so no business can add one yet.
4. One provider account (realm, shop) feeds at most one company platform-wide (amendment 5, ADR-0093:260); a revoked connection frees it.
5. A link maps one external object to one record and one record to one external object per connection; the link decides "already imported" before any idempotency key (a new mapping revision cannot import twice); an older external revision never overwrites a newer one (amendment 7).
6. An import link commits only in the transaction whose IMPORT-channel change document wrote its record (deferred check; amendment 7); a person's "Link to existing" is recorded as `linked_by`.
7. A run is `complete` only when every reconciliation pair is equal to the minor unit and no item of the run is pending, running, held or failed; else `held`.
8. The inbox keeps one entry per (connection, endpoint, provider event id); an identical body is a duplicate, a different body is quarantined.
9. Secret slots: only the worker login opens one; a version is written once; rotation retires the previous; the additional data is derived from the row identity.
10. Mappings: only the closed converter set and listed target fields are accepted; only a confirmed revision is returned to a run (I5).
11. The worker claims only due items of active connections in its tenant (`FOR UPDATE SKIP LOCKED`, bounded lease); at most 20 live webhook subscriptions per company.
12. The Connections module (`integration_hub`, label "Connections") is mounted empty: no entity, operation, query or surface, so no destination; the release was recompiled from base.

## Decisions
- Mapping storage is 0142, separate from 0141, so it can be withheld; the owner approved D2/D3 on 2026-12-11 ("Yes, as recommended"); the merge gate is the OWNER-DECISIONS-2026-12-11 amendment being on the train.
- Webhook subscriptions hang off a connection (the `webhook-out` connector) so destination secrets share the slot table.
- `revision_rank numeric` orders external revisions (QBO SyncToken, Shopify `updated_at` as epoch); equal rank with another digest is a held conflict.
- The link's same-transaction check reads the change document's `xmin` (no savepoint around a record write; the trust service takes none).
- The service principal may write import links through the runtime login; X42 G7 means it exists only in the demo.
- `connection_inbound_target` resolves scope from an unguessable connection id for the inbound route, worker login only (design §3.8); it is the one function without a tenant from context.
- Module local name `integration_hub` (not "connection"): a module id is name-law vocabulary, and generic code says "connection" everywhere.
- Shard postgres-77 (300 s → 340 s of 480).
- The KEK, `SecretResolver`, transport and fetch-site test are INT-1b; INT-2/3/5/9a/10 add operations and screens to this module one at a time; X16/CONNECT message channels land on these tables, not a new family.

## Controls (`test/evidence/INT-1a.expected-red.json`, 31) — `test/postgres/connection-core.test.ts`
Walls (one subtest per function, each attacked by company B's manager and by a tenant T2 manager of a company with A's uuid, in rolled-back transactions): `int1a-wall-connection-row` (9 functions), `-claimed-item` (2), and one each for list, secret retire/read, link decide, links for record, run reconcile/finish, item claim/attention/act, subscription set status/list, event source mark, mapping propose/confirm/head. Guard: `int1a-guard-company`, `-tenant`, `-manage`. Rules: `int1a-account-once`, `-link-first`, `-link-stale`, `-link-same-transaction`, `-reconciliation-gate`, `-inbox-body-changed`, `-claim-active`, `-mapping-closed-converters`, `-mapping-listed-targets`, `-mapping-confirmed-only`.
- Local replay (PostgreSQL 16, fake docker): 31/31 kill exactly their declared subtests and restore (a per-entry loop over the committed manifest). The CI evidence run is owed with the train.
- Not controlled: the execute grants (GRANT is unclassifiable; the test asserts `permission denied` for the runtime on worker functions).

## Gates
- Local: typecheck, eslint, prettier; `check:app-release`, `check:demo-release`; `check:expected-red` OK; module-press-law, surface-grammar (Connections 6, as Books measured surfaceless), tenant-completeness, expected-red-live-target (CLASSIFIED via `regen-shared`), test-reachability green; `connection-core.test.ts` 44/44; `rental-customize-discovery` green.
- Schema snapshots: evidence run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48716300370 at `e7a4272f` (fresh-tenant replay IDENTICAL; `db/schema.snapshot.json` DIFFERS +20719 -13866). Its artifact host is blocked from this sandbox, so the file was regenerated locally (PostgreSQL 16) with the known `attest_booking_approval` overload-order collation swap restored; the result has exactly CI's +20719 -13866. The train's schema step checks it.
- `test:unit` 1508 run: failures only in files edited mid-run; each re-run alone is green (booking-slot-ui, inventory-definition after re-pins). `test:compiler` 234/235 (determinism pins Node 22.22.2; this sandbox has 22.23.5). `test:agent` 99/100 (the one needs PostgreSQL; green alone with the fake docker). repository-hygiene 9 needs real docker (environment).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/connection-core.test.ts`: 44 subtests, among them "nothing changes for a business that adds no connection".
2. Open the app: the menu is unchanged (Connections has no destination yet).

## Filed
- Booking-slot chain digests and the X9 composed fixture's release root re-pinned (the authored app gained a module), as UI-POLISH-1 did.
- The secret slots stay in `platform` (no grant, forced RLS): a schema of their own fails managed-catalog attribution at every install (design §6 said a separate schema).
