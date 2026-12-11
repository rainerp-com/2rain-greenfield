# INTEGRATIONS-DESIGN — one generic connection block; QuickBooks Online history, Shopify orders, file import/export and webhooks out on it

Status: DRAFT (design; design read owed)
CI tier: docs

Design only, no product code, no migration written · Critical paths touched: none · stops: none.
Base `origin/packet/TRAIN-3` `c3910fd2` (migration top 0140). Design note: [`docs/design-notes/INTEGRATIONS.md`](../../design-notes/INTEGRATIONS.md).
Owner direction 2026-12-11: NetSuite level for small and mid businesses in about a week; building blocks; AI proposes mappings, a person confirms.

## Summary

ADR-0080 already rules the connector framework; what is built is per-connector tables (Address 0052/0058, fake card
0117), no secret store, no egress module, no webhook code, import S1 only (CSV, scalar create, 200 rows). This design
builds ADR-0080's tables once, generically: connection, envelope-encrypted secret slots, versioned confirmed mappings
(closed converter set, AI-proposed), a two-way-unique link table (nothing twice), items with a visible Needs attention
queue (fix, link, replay, skip), runs with per-currency reconciliation, one allow-listed transport, one signed inbound route.

## Claims (for the build; the review tests these)

1. An external (connection, kind, id) maps to at most one record; replays reuse the original idempotency key (note §3.4, §5 I1).
2. A money run is complete only when every per-currency source total equals the imported total and the opening clearing account is zero (§3.6, §4.2, I2).
3. Secret plaintext exists only inside `SecretResolver.use`; never in a runtime-readable table, log, error, item, outbox row or model request (§3.2, I3).
4. Only the transport module calls provider hosts, from the definition's allow-list; webhook-out refuses non-public addresses; CI reaches nothing (§3.7, I6).
5. A mapping reaches only fields a person could type into, and runs only once a person confirmed it and its release fence holds (§3.3, I5).
6. Imported writes go through `SemanticOperationGateway.invoke` (IMPORT channel), first-party and Customize types alike (§3.9).

## Slices (note §10)

| Packet | Size | Depends on |
| --- | --- | --- |
| INT-1 connection core (migration, secrets, transport, fixtures harness) | L | — |
| INT-2 worker and Needs attention | M | INT-1 |
| INT-3 mapping block and AI proposer | M | INT-1 |
| INT-5 OAuth and QBO read adapter | M | INT-1 |
| INT-10 webhooks out | M | INT-1, INT-2 |
| INT-4 every-type CSV/Excel import and export | M | INT-3, FILL s2a |
| INT-6 QBO masters | M | INT-2, INT-3, INT-5 |
| INT-9a inbound route and Shopify orders | M | INT-2, INT-3, INT-5 |
| INT-7 QBO opening balances and open AR/AP | L | INT-6 |
| INT-9b Shopify stock out | S | INT-9a |
| INT-8 QBO keep syncing | S | INT-6 |
| INT-11 (optional) QBO opening stock | M | INT-6, ONBOARDING S3 |

Waves: INT-1 · INT-2 ∥ INT-3 ∥ INT-5 · INT-6 ∥ INT-9a ∥ INT-10 ∥ INT-4 · INT-7 ∥ INT-9b ∥ INT-8 · INT-11.
INT-7 is serial with other ledger work; INT-9b and INT-11 are serial in the inventory kernel.

## Controls (planned; note §8)

Twelve expected-red controls, one per silent-harm claim: link uniqueness, inbox dedupe, reconciliation gate, exact
decimal parse, clearing zero, secret canary, host allow-list, webhook address guard, inbound HMAC, company scope,
mapping confirmation, mapping staleness. All on recorded fixtures and in-process fakes; no live third-party account.

## Owner decisions (Recommended in note §9)

D1 secrets: envelope-encrypted rows, KEK file, KMS later (Rec) · D2 mapping as closed converter data, not a workflow
body (Rec; names a plan §10.4 rung 8 tension) · D3 mappings as connection data, not release patches (Rec) · D4 AI sees
headers, types, 3 samples, credential-shaped columns stripped (Rec) · D5 QBO: masters, opening balances, open items
only (Rec) · D6 masters QBO→2rain until stopped; no two-way (Rec) · D7 Shopify stock out at fulfillment (Rec; switch
for at-import) · D8 Shopify customer by email else new party (Rec) · D9 carry Shopify prices and tax, hold on
mismatch (Rec) · D10 webhook payload = full record as owner may read (Rec) · D11 real provider calls demo-only until
SIGNIN-1 2b (Rec) · D12 owner creates Intuit and Shopify developer apps now (Rec) · D13 one spreadsheet library, FILL s2a's (Rec).

## Gates

`scripts/check-records.sh` on the docs commit. No CI dispatched, no PR (packet instruction).

## Test it yourself

Read `docs/design-notes/INTEGRATIONS.md` §2 (what exists) and §10 (the packet split); each §2 row cites a file and line.
