# INT-1a — The connection block's storage: one company's connections, links, work items, inbox, runs and subscriptions behind a tenant and company wall

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full (rides a train; no full run on this tip yet, so not queue-eligible alone)

Tier Critical (`db/migrations/**`, RLS and grants). Branch `packet/INT-1a` from `origin/packet/TRAIN-3` `5ea65f0f`. Design: `docs/design-notes/INTEGRATIONS.md` §3, §5, §6 and its design read (`docs/execution/reviews/INTEGRATIONS-DESIGN-design-read.md`, amendments 1-7 and the orchestrator ruling) on `origin/packet/INTEGRATIONS-DESIGN`. Migrations **0141** (connection core) and **0142** (mapping storage, D2/D3, its own file so it can be withheld). PostgreSQL shard **postgres-77**, new file `test/postgres/connection-core.test.ts` (estimate 40 s; 5 s locally, two servers). No reader rung. No stop. Fix round: `docs/execution/reviews/INT-1a-review.md` (ten findings, orchestrator ruling 2026-12-11).

## Claims
1. 0141 adds thirteen tenant tables (`platform.connections`, `_history`, `connection_links`, `_runs`, `_items`, `_attempts`, `_item_actions`, `_inbox`, `_inbox_conflicts`, `_reconciliations`, `webhook_subscriptions`, `webhook_event_sources`, `connection_secret_slots`) and 0142 two (`connection_mappings`, `_mapping_confirmations`): forced RLS, no policy, no table grant to any login; append-only tables refuse UPDATE/DELETE; business rows refuse DELETE.
2. Every read and write is a SECURITY DEFINER function (42 functions: 28 granted, 25 in 0141 and 3 in 0142; 14 internal) that takes tenant, environment and principal from the trusted context and names the company in every row predicate. A person needs a live membership covering the company (read) or `connector_configure` on `northstar.runtime:connector.connections` (manage); the link write runs a guard on every call and refuses a session with no principal (finding 3); the new `north_star_connector_worker` login has no membership and acts only inside its trusted tenant.
3. Nothing changes for a business without a connection: against a database migrated to 0140, no existing trigger, policy, relation ACL, routine body or ACL, or role membership changes, and everything added is a connection object; no product writer grants the configure permission, so no business can add one yet.
4. One provider account (realm, shop), compared case-folded, feeds at most one live company platform-wide (amendment 5, ADR-0093:260); a draft reserves it only inside its own tenant, so no tenant can squat another's (finding 5); a revoked connection frees it. A connection is added only for a live company of the release's legal-entity master.
4a. draft -> active never goes through `connection_set_status`: it consumes a `connectionActivate` staff decision proof (ADR-0080 "Who can connect a company"), which writes `enabled_by`; a live connection without one is refused by a named CHECK. Until sign-in item 1 closes the decision is offered only in a store claimed for the demo (finding 10).
5. A link maps one external object to one record and one record to one external object per connection, checked before any "unchanged" answer (finding 1); an inbound object with no revision rank or digest is skipped once linked (finding 7); an import link binds only an existing record of its own company (finding 10); the link decides "already imported" before any idempotency key (a new mapping revision cannot import twice); an older external revision never overwrites a newer one (amendment 7).
6. An import link commits only in the transaction whose IMPORT-channel change document wrote its record (deferred check; amendment 7); a person's "Link to existing" is recorded as `linked_by`.
7. A run is `complete` only when every reconciliation pair is equal to the minor unit, a run declared to carry money has at least one pair, and no item of the run is pending, running, held or failed; else `held`. A finished run is final: an item joins only a running run of its own connection (finding 4).
8. The inbox keeps one entry per (connection, endpoint, provider event id); an identical body is a duplicate, a different body is quarantined.
9. Secret slots: only the worker login opens one; a version is written once; rotation retires the previous; the additional data is derived from the row identity.
10. Mappings: only the closed converter set and listed target fields are accepted, NULL-safe (a missing key, NULL value or NULL listed field is a violation; finding 2); only a confirmed revision is returned to a run (I5); confirming an older revision never moves the head back, and a revoked connection takes no proposal or confirmation (finding 6).
11. The worker claims only due items of active connections in its tenant (`FOR UPDATE SKIP LOCKED`, bounded lease); at most 20 live webhook subscriptions per company.
12. The Connections module (`integration_hub`, label "Connections") is mounted empty: no entity, operation, query or surface, so no destination; the release was recompiled from base.

## Decisions
- Mapping storage is 0142, separate from 0141, so it can be withheld; the owner approved D2/D3 on 2026-12-11 ("Yes, as recommended"); the merge gate is the OWNER-DECISIONS-2026-12-11 amendment being on the train (not yet an ancestor of `origin/packet/TRAIN-3` at this fix round).
- Webhook subscriptions hang off a connection (the `webhook-out` connector) so destination secrets share the slot table.
- `revision_rank numeric` orders external revisions (QBO SyncToken, Shopify `updated_at` as epoch); equal rank with another digest is a held conflict.
- The link's same-transaction check reads the change document's `xmin` (no savepoint around a record write; the trust service takes none).
- The service principal may write import links through the runtime login; X42 G7 means it exists only in the demo.
- `connection_inbound_target` resolves scope from an unguessable connection id for the inbound route, worker login only (design §3.8); it is the one function without a tenant from context.
- Module local name `integration_hub` (not "connection"): a module id is name-law vocabulary, and generic code says "connection" everywhere.
- Shard postgres-77 (300 s → 340 s of 480).
- The KEK, `SecretResolver`, transport and fetch-site test are INT-1b; INT-2/3/5/9a/10 add operations and screens to this module one at a time; X16/CONNECT message channels land on these tables, not a new family.

## Controls (`test/evidence/INT-1a.expected-red.json`, 48) — `test/postgres/connection-core.test.ts`
Walls (one subtest per function, each attacked by company B's manager and by a tenant T2 manager of a company with A's uuid, in rolled-back transactions): `int1a-wall-connection-row` (9 functions), `-claimed-item` (2), and one each for list, secret retire/read, link decide, links for record, run reconcile/finish, item claim/attention/act, subscription set status/list, event source mark, mapping propose/confirm/head. Guard: `int1a-guard-company`, `-tenant`, `-manage`. Rules: `int1a-account-once`, `-link-first`, `-link-stale`, `-link-same-transaction`, `-reconciliation-gate`, `-inbox-body-changed`, `-claim-active`, `-mapping-closed-converters`, `-mapping-listed-targets`, `-mapping-confirmed-only`.
Fix round (one per finding, review numbering): 1 `int1a-link-one-record`; 2 `-mapping-null-violation` (closed-converters re-pointed); 3 `-link-guard-no-principal`; 4 `-run-final`, `-run-own-connection`, `-run-money-needs-pairs`; 5 `-account-once` (re-pointed at the case-folded index), `-account-no-squat`; 6 `-mapping-head-forward`; 7 `-link-null-rank`; 8 `-link-record-once`, `-link-revision-conflict`, `-run-items-gate`, `-secret-worker-only`; 10 `-link-company-binding`, `-company-live`, `-activation-proof`, `-activation-recorded`. `-link-first` also kills the NULL-rank subtest (same verdict), `-link-one-record` the both-ways subtest, `-run-items-gate` the reconciliation subtest (its held item); all declared.
- Local replay (PostgreSQL 16, fake docker) at `bf64fe9c`: `expected-red.mjs run` over the whole manifest, 48/48 reproduced and restored, 55 passing before each. The CI evidence run is owed with the train.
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
