# INT-1b — connection secrets, the one connector transport, a recorded-response harness and the fetch-site test

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)

No migration, no rung, no AGENTS §4 pathspec touched; Critical by charter (secrets, egress). Stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f`. Design: `docs/design-notes/INTEGRATIONS.md` §3.2, §3.7, §8 and the design read
(`docs/execution/reviews/INTEGRATIONS-DESIGN-design-read.md`, amendments 1-4, 6) on `origin/packet/INTEGRATIONS-DESIGN`.

## Claims
1. A secret is plaintext only inside `SecretResolver.use`: `SecretValue` prints `[secret]` through String, template, JSON,
   inspect, `%s/%o/%j`, spread and structuredClone; `reveal()` throws once `use` returns; an error thrown inside `use`
   that quotes the value leaves redacted. A canary is absent from structured log lines, errors, a browser JSON response
   (`staff-protocol.json`) and an OpenAI model request body (`connector-secrets.ts`, `connector-secrets.test.ts`).
2. A sealed slot (AES-256-GCM data key wrapped by the KEK, AAD = tenant‖env‖company‖connection‖slot‖version) opens only
   for the slot it was sealed for; a moved, re-versioned or tampered row, or an unknown KEK id, is `secretUnreadable`.
3. `connector-transport.ts` builds every URL from the definition (fixed host and path, encoded params, no caller URL),
   checks the built host against `allowedHosts` before I/O, HTTPS on 443 only, `redirect:'error'`, a per-operation
   deadline, request and response byte caps, allow-listed response headers; errors carry code + correlation id only.
4. CI and every process without `NORTH_STAR_CONNECTOR_DEMO=1` bind `RecordedTransport` (strict: an unrecorded request
   throws, global `fetch` is never reached); `CI` set refuses live even with the demo switch (D11: demo-only).
5. A recorded fixture holds no credential: auth/cookie headers and credential-shaped values are refused at load.
6. `test/architecture/connector-egress-sites.test.ts` lists every outbound-connection site in product source (fetch,
   outbound node:http(s)/net/tls/dgram/http2, undici, ws, model SDKs, WebSocket/EventSource/XMLHttpRequest, dynamic
   import/require/getBuiltinModule) by file and count; `connector-transport.ts` is the only connector site.
7. A missing or refused KEK file never throws: `loadSecretKeyring` reports `not-configured` and `use` refuses with
   `connector.secretsNotConfigured` (amendment 6).

## Assumed seam with INT-1a (built in parallel; checked against `origin/packet/INT-1a` `15a2cc9b`)
- `SecretSlotStore.read` = `platform.connection_secret_read(company, connection, slot)` (connector worker role; current
  unretired version: `version, kek_id, nonce, ciphertext, aad`); `write` = `connection_secret_put(…, next_version, kek,
  nonce, ciphertext)`, which refuses any version but latest + 1. `secretAad` is byte-for-byte INT-1a's generated `aad`
  text `tenant|env|company|connection|slot|version`; slot names follow its `^[a-z][a-z0-9_]{0,47}$`. The PostgreSQL
  adapter over those two functions is not built here (INT-2 binds it); `MemorySecretSlotStore` is the in-process twin.

## Decisions
- KEK file `NORTH_STAR_SECRET_KEK_FILE`: `kek-id=<base64 32 bytes>` lines, last line seals, all open; same file checks
  as the connector key file (absolute, outside checkout, regular, 0600, own uid, ≤ 64 KiB).
- `purpose` is recorded through an observer (`SecretUseEvent`, never the value); not bound into the AAD, because the
  design fixes the AAD columns and a slot already has one purpose.
- `looksLikeCredential` (value shape only) lives in `connector-secrets.ts` for INT-3 to reuse; column-name stripping is INT-3's.
- Webhook-out's person-supplied destination is not in this transport; INT-10 adds `webhook-transport.ts` and one SITES row.
- Fetch-site scope is shipped source (`packages/*/src`, `apps/*/src`, `apps/web/observability`); browser code inside
  string literals and the PDF worker's no-network probe are not server egress and are not parsed.
- Nothing is wired into the composition root: no boot path changes (INT-2's worker binds the resolver and transport).
- Real provider calls and the service principal are demo-only until SIGNIN-1 2b (amendment 2); no screen, no new operation.
- Name law (amendment 1): no first-party record type or operation is named; fixture connector is `fake-provider`.
- PostgreSQL shard (amendment 3): none; all new tests are unit/architecture (unit < 1 s each locally).
- D1/D2/D3: owner "Yes, as recommended" 2026-12-11 (design read addendum); the ADR-0080 amendment text is the
  OWNER-DECISIONS-2026-12-11 docs packet's, not this one's.

## Controls (`test/evidence/INT-1b.expected-red.json`, 8 entries; `expected-red.mjs run` reproduced 8/8 and restored)
- `secret-value-serializes-to-plaintext` -> claim 1 (log line, browser response, model request).
- `error-inside-use-keeps-plaintext` -> claim 1 (error). `secret-outlives-its-use` -> claim 1 (scope).
- `sealed-row-not-bound-to-its-slot` -> claim 2. `transport-host-allow-list` -> claim 3.
- `ci-binds-live-transport` -> claim 4. `fixture-credential-check` -> claim 5. `second-connector-egress-site` -> claim 6.

## Gates
typecheck, eslint, prettier green; `regen-shared --check` current; test:unit 1559/1559 (after fetching history the shallow
clone lacked); rental-customize-discovery 52/52, longest compile step 43.1 s (limit 90 s unchanged). Architecture:
connector-egress-sites, expected-red-live-target, module-press-law, test-reachability green; repository-hygiene 12/13
(the one red needs docker, absent here); dependency-boundaries not completed locally (400 s timeout). No PostgreSQL file.
The AAD alignment commit after the full unit run re-ran the two connector files and the 8 expected reds only.
No full CI, no PR (packet instruction); full CI rides a train.

## Test it yourself
`node --import tsx --test test/unit/connector-secrets.test.ts test/unit/connector-transport.test.ts test/architecture/connector-egress-sites.test.ts`
(19 pass). Add `void fetch;` to `connector-secrets.ts`: the egress-site test names it. `node test/helpers/expected-red.mjs run --manifest test/evidence/INT-1b.expected-red.json`.

## Filed
- `scripts/scrub-connector-fixture.mjs` (design §8) is not built: INT-5 records the first real fixtures; the load-time check covers committed ones.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INT-1b","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"142fc41672f3f6daa0a0eb134a952824042e549c","changedPaths":["docs/execution/packets/INT-1b.md","docs/execution/packets/TRAIN-3.md","package.json","packages/postgres-provider/package.json","packages/postgres-provider/src/connector-secrets.ts","packages/postgres-provider/src/connector-transport.ts","test/architecture/connector-egress-sites.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INT-1b.expected-red.json","test/fixtures/connectors/fake-provider/basic/exchanges.json","test/helpers/connector-fixtures.ts","test/helpers/reachability-producers.ts","test/unit/connector-secrets.test.ts","test/unit/connector-transport.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"SecretResolver"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"SecretValue"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"loadSecretKeyring"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"sealSecret"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"secretAad"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"looksLikeCredential"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"MemorySecretSlotStore"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"hostAllowed"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"buildConnectorRequest"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"liveConnectorTransport"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"RecordedTransport"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"selectConnectorTransport"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"fixtureCarriesSecret"},{"path":"test/architecture/connector-egress-sites.test.ts","name":"egressSites"}]}
```
