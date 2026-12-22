# INT-1b — connection secrets, the one connector transport, a recorded-response harness and the fetch-site test

Status: AMENDED (fix round 2 done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48907526544

No migration, no rung, no AGENTS §4 pathspec touched; Critical by charter (secrets, egress). Stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f`. Design: `docs/design-notes/INTEGRATIONS.md` §3.2, §3.7, §8 and the design read
(`docs/execution/reviews/INTEGRATIONS-DESIGN-design-read.md`, amendments 1-4, 6) on `origin/packet/INTEGRATIONS-DESIGN`.

## Claims
1. A secret is plaintext only inside `SecretResolver.use`: `SecretValue` prints `[secret]` on every serialization path;
   `reveal()` throws once `use` returns; a thrown value is walked whole (message, stack, cause, errors, own props,
   non-Errors; plain, base64(url), percent/form/JSON, Basic `user:secret` forms) and one that carries the secret, or a
   Promise, iterator, generator, WeakRef or prototype accessor (never walked), leaves as a fresh name + redacted-message
   error (seeded 300-case property test). No canary in log lines, errors, a browser response or an OpenAI request body.
2. A sealed slot (AES-256-GCM data key wrapped by the KEK, AAD = tenant‖env‖company‖connection‖slot‖version) opens only
   for its slot; a moved, re-versioned or tampered row or unknown KEK id is `secretUnreadable`; a retired top version
   does not wedge the slot (next = max(all) + 1).
3. `connector-transport.ts` builds every URL from the definition (unfilled/unused placeholders refused, no caller URL),
   checks the built host before I/O, HTTPS/443 only, `redirect:'error'` (`redirectRefused`), one deadline for headers
   and body, byte caps, allow-listed response headers under a cookie/authorization/own-auth-header floor; auth (Bearer, Basic,
   named header) and encoding (JSON, form with secret fields) are the definition's; a connection of another connector
   is refused; every error, slot errors included, carries code + correlation id only.
4. Live only with required `localDemo` (identity mode LOCAL_DEMO) and, in the REAL `process.env`, the demo switch set and
   `CI` unset (D11); an injected environment only narrows. Else strict `RecordedTransport`. The live transport is not
   exported and re-checks the rule on every send (`realProviderOutsideDemo`).
5. A fixture holds no credential: auth/cookie headers; credential-shaped header values, URL path segments, query values,
   body pieces (split again on `.` and `/`), form fields, JSON leaves and JSON-in-strings; an unparseable URL: refused.
6. `connector-egress-sites.test.ts` (scanner `test/helpers/connector-egress-scanner.ts`) lists every outbound site in
   product source by file and count — fetch/WebSocket/EventSource/XMLHttpRequest bare, declared, or on any receiver but
   a once-declared `const` object literal without spread; egress-module (or subpath) import, re-export, `default` binding,
   `import =`, import()/require()/module.require/getBuiltinModule, string or template specifier; one connector site.
7. A missing or refused KEK file never throws: `not-configured`, and `use` refuses `connector.secretsNotConfigured`.

## Assumed seam with INT-1a (built in parallel; checked against `origin/packet/INT-1a` `15a2cc9b`)
- `SecretSlotStore.read` = `platform.connection_secret_read(company, connection, slot)` (connector worker role; current
  unretired version: `version, kek_id, nonce, ciphertext, aad`); `write` = `connection_secret_put(…, next_version, kek,
  nonce, ciphertext)`, which refuses any version but latest + 1. `secretAad` is byte-for-byte INT-1a's generated `aad`
  text `tenant|env|company|connection|slot|version`; slot names follow its `^[a-z][a-z0-9_]{0,47}$`. The PostgreSQL
  adapter over those two functions is not built here (INT-2 binds it); `MemorySecretSlotStore` is the in-process twin.
- `latestVersion` = max(version) over all rows, retired included (INT-2's adapter; settle with INT-1a). INT-2's worker
  takes the definition from the registry and `connectorId` from the connection row, and carries that red.

## Decisions
- KEK file `NORTH_STAR_SECRET_KEK_FILE`: `kek-id=<base64 32 bytes>` lines, last seals, all open; connector-key file checks.
- `purpose` goes to an observer (`SecretUseEvent`, never the value), not the AAD (design fixes the AAD columns).
- `looksLikeCredential` (value shape only) lives in `connector-secrets.ts` for INT-3 to reuse; column-name stripping is INT-3's.
- Webhook-out's person-supplied destination: INT-10's own `webhook-transport.ts` and one SITES row.
- Fetch-site scope: `packages/*/src`, `apps/*/src`, `apps/web/observability`; browser code in string literals is not parsed.
- Nothing wired into the composition root. Round-2 ruling (2) "refuses under real CI or demo identity" read with (3) and
  D11 as "outside demo identity"; INT-2 passes `localDemo: identityMode === 'LOCAL_DEMO'`. Tests patch the real env.
- Basic: the slot holds `user:password`; secret form fields record as `[secret]`. Fixtures carry no UUIDs or 13-19 digit
  ids: INT-5's scrubber (`scripts/scrub-connector-fixture.mjs`, design §8, filed: not built) rewrites them to short
  synthetic ids (`fake-id-1`); the classifier is not loosened.
- Name law: no first-party names (`fake-provider`). PostgreSQL shard: none. D1/D2/D3: owner yes 2026-12-11 (ADR-0080).
- Secret-shaped test values are built at run time from fragments (round-2 item 1); `.gitleaksignore` is TRAIN-3's.

## Controls (`test/evidence/INT-1b.expected-red.json`, 43 entries; `expected-red.mjs run` reproduced 43/43 and restored)
8 original + 24 fix round 1 (F1-F10 of the review) + 11 fix round 2: `real-environment-replaced-by-injected` (2),
`live-outside-local-demo-identity` (3), `egress-scanner-{default-binding,receiver-exempt-by-name,spread-receiver,
subpath-specifier,module-require}` (4), `redaction-walks-{into-opaque-values,past-prototype-accessors}` (5),
`own-auth-header-echoed` (6), `fixture-pieces-not-split-on-stop-and-slash` (7). The five over-broad controls
(`ci-binds-live-transport`, `fixture-credential-check`, `redirect-followed`, `unrecorded-request-answered`: whole file,
every red declared; `response-header-allow-list-ignored`: two tests narrowed, one red). Three drifted originals re-pointed;
`fixture-text-not-split` declares its 2nd red; `fixture-path-segments-unscanned` reds on a percent-encoded segment.

## Gates
Fix round 2 (`pnpm install --frozen-lockfile`): typecheck, eslint, prettier green; `regen-shared` nothing to regenerate;
test:unit 1577/1577 (unshallowed; shallow: 21 history reds); connector files 37/37, also under CI=true (no outbound network:
spies and 127.0.0.1 servers only). Architecture: connector-egress-sites, expected-red-live-target, module-press-law,
test-reachability green; repository-hygiene 122/123 (the red needs docker: `docker ps failed`, also with fake-docker).
No PostgreSQL file touched. No full CI, no PR (packet instruction); full CI rides a train.

## Test it yourself
`node --import tsx --test test/unit/connector-secrets.test.ts test/unit/connector-transport.test.ts test/architecture/connector-egress-sites.test.ts`
(37 pass). Add `void fetch;` to `connector-secrets.ts`: the egress-site test names it. `node test/helpers/expected-red.mjs run --manifest test/evidence/INT-1b.expected-red.json`. TRAIN-8 (integrator, confirm-2 ruling): CI detection follows address-provider.ts (any non-empty CI, "0"/"false" included; control `ci-zero-or-false-not-ci`); `live()` defaults to a counting fetch tripwire (`live-helper-default-fetch`); four controls run their whole file and declare every red; 45 entries.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INT-1b","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"7089eb479ec10e2b5f7aad00fea399dd8faba738","changedPaths":["docs/execution/packets/INT-1b.md","package.json","packages/postgres-provider/package.json","packages/postgres-provider/src/connector-secrets.ts","packages/postgres-provider/src/connector-transport.ts","test/architecture/connector-egress-sites.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/INT-1b.expected-red.json","test/fixtures/connectors/fake-provider/basic/exchanges.json","test/helpers/connector-egress-scanner.ts","test/helpers/connector-fixtures.ts","test/helpers/reachability-producers.ts","test/unit/connector-secrets.test.ts","test/unit/connector-transport.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"SecretResolver"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"SecretValue"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"loadSecretKeyring"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"sealSecret"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"secretAad"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"looksLikeCredential"},{"path":"packages/postgres-provider/src/connector-secrets.ts","name":"MemorySecretSlotStore"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"hostAllowed"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"buildConnectorRequest"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"RecordedTransport"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"selectConnectorTransport"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"fixtureCarriesSecret"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"realProviderCallsAllowed"},{"path":"packages/postgres-provider/src/connector-transport.ts","name":"FORBIDDEN_RESPONSE_HEADERS"},{"path":"test/helpers/connector-egress-scanner.ts","name":"egressSites"}]}
```
