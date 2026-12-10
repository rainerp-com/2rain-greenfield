# LOGISTICS-AUDIT-1 — what a logistics company can and cannot build through Customize only

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48608913003
Packet: test and audit doc only. No product code, no migration. Base `origin/main` `1875077fb`; branch `packet/LOGISTICS-AUDIT-1`. Pre-tenant mode (ADR-0066) applies; nothing here touches storage.

## Claims
1. `test/unit/logistics-discovery.test.ts` (85 cases, about 35 s) runs each step a freight owner would take (customers and places, shipment with windows, rate sheet and quote, trucks / trailers / drivers and diaries, stops in order, proof of delivery, status, driver time and pay, truck upkeep, invoicing and cash, supplies) through the real parser and apply path with the link check; probes also run the real compiler in process. Refusals are asserted with exact text.
2. `docs/execution/audits/LOGISTICS-CUSTOMIZE-GAPS.md` opens with "What blocks a logistics company (2026-12-10)": 15 ordered items, each with the refusal, the generic block that closes it (existing designs named), size, Critical or not, and the businesses that need it; then a plain summary and the step table.
3. The test is registered like the fab discovery test: `test/helpers/reachability-producers.ts`, the `test:unit` list in `package.json` (same order) and the suite pin in `test/architecture/repository-hygiene.test.ts`.

## Gates
- Local: `tsc --noEmit`, eslint and prettier clean; test file 85/85 in about 35 s; `repository-hygiene` passes except the known root-only "matrix lock" case.
- Full CI: the run on line 4, verified `success` with `gh run view <id> --json conclusion`.

## Test it yourself
1. `node --import tsx --test test/unit/logistics-discovery.test.ts` (under a minute): 85 pass.
2. Read the first section of `docs/execution/audits/LOGISTICS-CUSTOMIZE-GAPS.md`; to see one refusal live, `LOGI_DUMP=/tmp/d.txt node --import tsx --test test/unit/logistics-discovery.test.ts` and open `/tmp/d.txt`.

## Decisions
- No isolated worker: the compile runs in process on the applied package relabelled `firstParty`, which skips only the attestation gate (no gate changed; the relabel lives in the test). Cross-check once: L40b and L40c through the worker gave the same refusal text.
- A step that works only by hand-typed JSON is recorded as not closed (rental audit rule).
- The top Critical finding is that booking a type makes every total over records linking to it refuse at compile (L25b vs L22b); ROLLUPS-DESIGN names the refusal but does not lift it.
- Count literals: none changed beyond the three registration lines (main + own delta of one test file).
