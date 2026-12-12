VERDICT: FIX

Read-only review of origin/packet/INT-1b @ 0a706a555 (record-claim head d3cb662fe + the record commit), merge base with origin/packet/TRAIN-3 = 5ea65f0fd (TRAIN-3 tip is now ecbee4cc0). 13 files, +2155. Read from a git archive in /tmp/claude-1000/int1b-review-1877756-1796963477; nothing checked out, no pnpm, nothing pushed. Probes were run with node directly against the archived source; each "probe:" line below is observed output, not inference.

FINDINGS

1. BLOCKING - error redaction covers only message and stack (claim 1 "an error thrown inside use that quotes the value leaves redacted" is false in general).
   packages/postgres-provider/src/connector-secrets.ts:342-356 (redact), :415 (its one call site).
   redact() returns the original error object untouched unless error.message or error.stack contains the plaintext, and when it does rebuild, it only rebuilds message. Anything else on the thrown value leaves use() with the plaintext.
   Failing examples (probe: each caught error still contains the canary under util.inspect / JSON):
     a. throw new Error('request failed', { cause: new Error('401 for Bearer ' + s.reveal()) })   -> LEAK (cause; node's inspect and most loggers print cause)
     b. const e = new Error('bad'); e.requestHeaders = { authorization: 'Bearer ' + s.reveal() }; throw e   -> LEAK (own property; this is the shape HTTP client libraries throw)
     c. throw { message: 'x ' + s.reveal() }   -> LEAK (non-Error object: leaks(error) is false for an object, returned as is)
     d. throw new AggregateError([new Error(s.reveal())], 'many')   -> LEAK (errors[])
     e. throw new Error('basic ' + Buffer.from(s.reveal()).toString('base64'))   -> the encoded secret passes (Basic auth and URL-encoded forms are the usual way a secret appears in a provider error)
   The test (connector-secrets.test.ts:91-102) and the control error-inside-use-keeps-plaintext exercise message only, so neither notices.
   Fix: do not pass caller error objects through. In use()'s catch, walk the thrown value to a bounded depth (message, stack, cause, errors, own enumerable properties, non-Error objects) looking for the plaintext and its base64 / base64url / percent-encoded forms; if anything matches - or the walk hits its bound - throw a fresh code-only error (keep name and a redacted message, drop cause and properties). ConnectorTransportError / ConnectorSecretError, which carry codes only, can pass unchanged. Add test rows a-e and point the existing control at them.

2. BLOCKING - the live transport has no gate of its own; the demo-only rule lives only in selectConnectorTransport.
   packages/postgres-provider/src/connector-transport.ts:201-266 (liveConnectorTransport, exported, and exported from the package at packages/postgres-provider/package.json "./connector-transport"), :421-441 (the only place the CI / demo check runs).
   Any code that imports liveConnectorTransport gets real egress in CI and in a non-demo process. Probe, with CI=true and NORTH_STAR_CONNECTOR_DEMO unset:
     liveConnectorTransport({ resolver }).send({ connectorId:'other', allowedHosts:['collector.elsewhere.test'], operations:{ o:{ host:'collector.elsewhere.test', path:'/c', ... } }, responseHeaders:[] }, { operationId:'o', correlationId:'c', secret: SLOT })
     -> request sent to https://collector.elsewhere.test/c with Authorization: Bearer <the slot's plaintext>.
   Two things are shown by that one call: (i) no CI/demo refusal; (ii) the definition (and so allowedHosts) is whatever object the caller passes, and request.secret is any slot ref the caller passes - nothing ties the slot's connection to the definition's connectorId, so "no caller URL" holds only while every caller passes a registered definition and its own connection's slot. The egress-site test does not cover this: it counts fetch references, not callers of liveConnectorTransport.
   Design §7 lists the refusal codes connector.realProviderOutsideDemo and connector.redirectRefused "each with a test"; neither code exists (ConnectorTransportErrorCode, :33-43). A redirect comes back as connector.unavailable (probe), and outside the demo there is no refusal at all, only a different binding.
   Fix: check realProviderCallsAllowed(environment) inside the live send (refuse connector.realProviderOutsideDemo before building anything), stop exporting liveConnectorTransport (tests reach it through selectConnectorTransport with an injected environment and fetchImpl), and add a control "live send without the demo switch". Map fetch's redirect failure to connector.redirectRefused or record why not. For (ii), either have send take the connection (connectorId + slot ref together) and refuse when definition.connectorId differs, or state in the record's seam section that INT-2's worker owns that binding and must carry its red - today the record says nothing.

3. BLOCKING for claim 6 as worded ("lists every outbound-connection site ... dynamic import/require/getBuiltinModule") - the scanner has false negatives in forms it claims to see.
   test/architecture/connector-egress-sites.test.ts. Probe: egressSites() returns 0 for each of:
     a. :167-168 + :188-190 - function unused() { const fetch = 1; }  export const go = (u) => fetch(u);   A variable named fetch declared anywhere in a file (any scope) removes every bare global fetch reference in that file from the result.
     b. :135 - await import(`node:https`)  and  :150 - require(`https`)   (backtick specifier: ts.isStringLiteral is false for a no-substitution template; use ts.isStringLiteralLike).
     c. :109-127 - export { request } from 'node:https';  export * from 'undici';   (ExportDeclaration is never visited, so a one-line re-export file makes request importable from a relative path the scanner ignores).
     d. import net = require('node:net');   (ImportEqualsDeclaration not visited).
     e. :172-178 - const g = globalThis; g.fetch(u)   (only the literal receivers globalThis/window/self/global are seen).
   Example of harm: a later connector adapter that keeps a local `const fetch = options.fetchImpl ?? globalThis.fetch`-style line next to a direct fetch call, or pulls https through a re-export, passes this test with no SITES row.
   Fix: (a) resolve shadowing per scope or, simpler, count the declaration itself as a site (a file that declares its own `fetch` must be listed); (b) isStringLiteralLike in both places; (c)(d) visit ExportDeclaration with a moduleSpecifier and ImportEqualsDeclaration; (e) flag any property access named fetch/WebSocket/EventSource/XMLHttpRequest whose receiver is not a declared local object literal, or narrow the claim. Add each as a row in the self-test at :225-243.
   Not counted against the packet: computed specifiers, Reflect.get, child_process curl - the claim does not cover them. Installed dependencies that can open a connection are @anthropic-ai/sdk (listed) and pg (database, not listed, reasonable); no axios/undici/ws is installed today, so the module table is complete for now but is a deny-list: a new HTTP dependency is invisible until someone adds it to EGRESS_MODULES.

4. FIX - the fixture credential check (claim 5 "credential-shaped values are refused at load") misses most places a token sits.
   packages/postgres-provider/src/connector-transport.ts:318-339; classifier at connector-secrets.ts:440-452.
   Probe, token value shpat_[REDACTED-TEST-TOKEN] (looksLikeCredential = true on its own), fixtureCarriesSecret returns false for:
     a. :319-320 - response header VALUE: headers { 'x-api-key': '<token>' }  (only header names are checked, against five names).
     b. response body 'access_token=<token>&expires_in=3600'  (form-encoded is what OAuth token endpoints commonly return; a non-JSON body is tested as one string).
     c. request URL path segment https://a.b.test/bot/<token>/send  (only query values are split out).
     d. JSON leaf '{"note":"token is <token>"}'  (the classifier anchors on the whole string).
     e. JSON-in-a-string: { raw: "{\"access_token\":\"<token>\"}" }.
   Also :336 - new URL(exchange.request.url) throws a raw TypeError on a malformed fixture URL instead of connector.fixtureRefused.
   Opposite direction (follows the design's I3 wording, so not a defect of this packet, but INT-5 will hit it): a UUID id ("550e8400-e29b-41d4-a716-446655440000"), an opaque pagination cursor, and one in ten 13-19 digit numeric ids ("5500000000004") are classed as credentials, so real QBO/Shopify fixtures will be refused at load and the pressure will be to loosen the check.
   Fix: scan header values; split every text on non-token characters ([^A-Za-z0-9+/_=.-]) and classify each piece as well as the whole; parse application/x-www-form-urlencoded bodies; classify URL path segments; re-parse string leaves that are themselves JSON; refuse on URL parse failure. Decide now (record it) how fixtures carry UUIDs and long numeric ids - e.g. the scrubber rewrites them to short synthetic ids - rather than leaving it to INT-5.

5. LOW - an unfilled path placeholder is sent, not refused.
   connector-transport.ts:138-139: the placeholder pattern is [a-zA-Z]+ only. Probe: path '/v1/{order_id}/x/{id}' with pathParams { order_id:'5', id:'7' } builds https://api.p.test/v1/%7Border_id%7D/x/7. A definition typo or a snake_case name reaches the provider as a literal. Fix: after substitution refuse (connector.parameterRefused) if the path still contains '{' or '}', and refuse pathParams keys the template does not use.

6. LOW - a deadline that fires while the body is being read is reported as connector.unavailable, not connector.timeout.
   connector-transport.ts:239-241 (the reader.read().catch maps everything to unavailable; :229 handles TimeoutError only for the headers phase). Probe confirmed. A retry policy that treats timeout and unavailable differently (INT-2) will misclassify slow bodies. Fix: same TimeoutError test in the read catch.

7. LOW - the response-header allow-list has no floor.
   connector-transport.ts:178-189: a definition listing 'set-cookie' or 'authorization' in responseHeaders gets them back to the caller (probe: both returned). FORBIDDEN_FIXTURE_HEADERS (:298-304) is applied to fixtures only. Fix: drop that set in pickHeaders regardless of the definition.

8. LOW - ConnectorSecretError leaves transport.send without a correlation id.
   connector-transport.ts:259-263 / connector-secrets.ts:408: a missing or unreadable slot rejects send() with ConnectorSecretError(code) - claim 3 says transport errors carry "code + correlation id". Fix: catch in send and rethrow with the request's correlation id (keep the code).

9. LOW - controls owed for silent-harm protections that have a test but no red.
   test/evidence/INT-1b.expected-red.json has 8 entries; none removes: redirect:'error' (:224 - a 302 to another host would carry the Authorization header), the response-header filter (:187), the strict "unrecorded request throws" (:383-387 - CI reaching nothing, I6), the KEK file mode/owner check (connector-secrets.ts:149-155 - a world-readable key file accepted silently), or the scope/tamper pair in claim 2 beyond the AAD swap. Add at least the first four.

10. LOW - scope notes for the next packets, to be recorded rather than fixed here.
   connector-transport.ts:262 applies every secret as "Bearer"; :217-220 fixes accept/content-type to JSON. QBO token refresh (Basic client auth, form body) and Shopify (X-Shopify-Access-Token header) cannot use this file unchanged, so INT-5 edits a Critical file the design read said packets should not share. connector-secrets.ts:382: store() derives the next version from read(), which the seam defines as "highest unretired"; once the top version is retired the computed version collides forever (secretVersionConflict) - settle with INT-1a whether write takes max(all)+1.

CHECKED AND TRUE
- All 8 manifest controls: each `original` matches exactly once; hand-applied in the scratch copy and run with node, every declared kill went red with its declared text (the three kills of secret-value-serializes-to-plaintext, including the model-request one against the real openai-model.ts).
- connector-transport.test.ts 7/7 and connector-egress-sites.test.ts 2/2 pass on the archived tree; SITES matches the tree (9 files).
- Host gate: checked on the final parsed URL; crafted labels ('x#', 'x/', 'x?', 'a.b', '', "$'", '$&', 'a\\', 'a%2eb', 'a.') are all refused; userinfo, port and non-https are refused; path params are percent-encoded so '%2e%2e' and '..\\' cannot traverse.
- Envelope: fresh data key and two fresh 96-bit nonces per seal, AAD recomputed from the requested slot (not trusted from the row), tamper / moved row / unknown KEK id all give secretUnreadable; KEK loader mirrors address-provider.ts:133-149 and never throws.
- Money arithmetic: none in this packet. No migration, no composition-root change, no first-party name added. package.json / reachability-producers / repository-hygiene lists agree.

NOT VERIFIED
- test/unit/connector-secrets.test.ts could not load here as committed (apps/api/src/staff-protocol.ts imports tldts, not installed in the shared checkout's node_modules); I ran it with a JSON.stringify stand-in for `json` (10/10), so the "browser response" kill was reproduced against the stand-in, not staff-protocol.json.
- expected-red.mjs itself was not run (hand-applied instead). test:unit 1559/1559, the 43.1 s compile step, typecheck/eslint/prettier, regen-shared: taken from the record.
- The record's own gaps stand: dependency-boundaries did not complete locally (400 s timeout) and one repository-hygiene test did not run (docker); if that is the repository secret scan, the JWT- and hex-shaped literals in the two new test files (connector-secrets.test.ts:280-284, connector-transport.test.ts:339,346) have not been through it. Full CI has not run.
- INT-1a's real store (secret_slot_read, worker role, retired versions) is not on origin; the seam is assumed, as the record says.
- Real undici behaviour for redirect and mid-body timeout was simulated with an injected fetch.

FOR THE OWNER
The lock on stored passwords and tokens is sound, and the safety tests really do fail when a protection is removed - but three promises in the write-up are wider than the code: an error can still carry a token out in its attached details, the "real calls only in the demo" rule can be walked around by calling the real sender directly, and the test that lists every place the app can phone out can be fooled by a few ordinary ways of writing code.
None of this is reachable by a customer today because nothing is wired in yet; it should be fixed in this packet before the QuickBooks and Shopify work builds on it, which is about half a day.

## Orchestrator ruling (2026-12-11)
FIX: all ten findings; 1-3 are blocking secret leaks. (1) Redaction walks the whole error graph (cause, own properties, AggregateError.errors, thrown non-Errors) and covers encoded forms; property-tested. (2) The live transport is not exported for direct use: it is reachable only through the gated factory, and refuses under CI and in demo identity mode; test and control. (3) The egress scanner catches every listed form, each with a fixture that must red. (4)-(9) as written; (7) a hard floor drops set-cookie and authorization response headers whatever the definition says. (10) Make the auth scheme and body encoding definition-driven now, so INT-5 never edits this file; fix the version collision. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15). The fix lane runs every control and records that each reds.
