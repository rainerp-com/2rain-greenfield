# BUILTINS-TO-BLOCKS-DESIGN — built-in orders, invoices and bills become first-party packages in the Customize lineage

Status: DRAFT (design; read owed)
CI tier: none (docs)
Design only, no product code · Critical paths touched: none · stops: none (owner questions Q1-Q3 in the note).
Base `origin/main` `8ea293e1`. Design note: `docs/design-notes/BUILTINS-TO-BLOCKS.md`. Owner direction 2026-12-12.

## Claims
1. Every built-in record, screen and gateway an owner cannot author is inventoried with file evidence (note §1).
2. The cause is a second metadata lineage. First-party modules are `definition.ts`, not patches, and a
   whole-entity `tierBoundary` (`apply/shared.ts:98-110`) is used instead of the published dependency set (§1.1).
3. Built-in invoices and bills do not post to the ledger (`settlement-capability-executor.ts:46-55`). Owner open
   items do (§1.2 F-a).
4. Target: first-party packages are `CustomizationPatch[]` chains on the same `applyOne`. The owner extends,
   copies or replaces them (§2.1-2.2).
5. Ten generic blocks B1-B10 bind existing Tier-B capabilities. None lets tenant content produce a Tier-B fact
   (§2.3-2.4, plan §10.6).
6. Migration is byte-equal per module. Ids, storage, receipts and idempotency keys do not move. No gate relaxes
   (§3).
7. Customize, the assistant and the scheduler are LOCAL_DEMO-only (`composition-root.ts:231-334`). Slice S2
   wires them for real sign-in (§1.4, §4 S2).

## Decisions
- First-party packages are patch chains compiled at build, not database-seeded (§5.1).
- The extension boundary is the capability's published dependency set, not a widened allowlist (§5.2).
- Package types keep core typed tables. Identity is storage-independent (§5.3).
- Recommended: the invoice and bill fold into the open-item engine, posting from a governed enable. Owner ruling
  Q1 (§5.4).
- S1 and S2 run first, in parallel. They share no file (§5.6).

## Slices
S1 PKG-CHAIN-1 Location chain, byte-equal (S, not Critical; first, independently landable) ·
S2 SIGNIN-CUSTOMIZE (M, Critical: grant path) · S3 PKG-CHAIN-2 all modules (L) · S4 ROLE-BIND (L, Critical) ·
S5 EXTEND-1 dependency-set boundary (M) · S6 PRICE-SOURCE (M) · S7 STOCK-EFFECTS reserve/ship/receive (L, Critical) ·
S8 CONVERT incl. `bill` (M, Critical) · S9 POSTING-BIND (L, Critical, Q1) · S10 COPY-REPLACE (M) ·
S11 BACK-ORDER (S) / DROP-SHIP (L, C) / RMA (L, C) after Q2. Acceptance and expected-red controls: note §4.

## Controls
None in this packet (docs). Each slice names its expected-red controls in note §4.

## Gates
Docs-only: `scripts/check-records.sh`. No CI tier (docs).

## Test it yourself
Read note §0, §1.3 (what an owner type cannot do today), §4 S1-S2 and §7 (three owner questions).

## Filed
- X5-DOCGEN-2 (`bill` target) was reverted on main (`38f12d5e`). S8 must read why before re-landing.
- Plan §10.3 ("no whole new modules at launch") needs an ADR before S3 (Q3).
