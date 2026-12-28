# ADR-0011: Compiled module storage and transitions

Date: 2026-07-22
Status: ratified — Freeze F ratification is recorded by the G2-P2 completion in `docs/execution/ledger.md`
Tier: Critical (review per `review-tiers`)

> **AMENDED 2026-07-28 by [ADR-0023](ADR-0023-storageless-platform-capability-tier.md).**
> The clause below at "No module-specific Q0/O0 handler, SQL, route, tool, kernel branch, or
> registry is emitted or admitted" is **narrowed, not repealed**. ADR-0023 admits one
> **storage-less Tier-B platform capability** — saved filters, and only saved filters —
> selected structurally (no storage projection required, storage class absent or null, no
> managed DDL emitted, and a versioned provider registration executing the exact declared
> surface), never by provenance or namespace. Everything in this ADR continues to bind
> **Tier-A managed entities without exception**, and the generic interpreter remains
> exclusive for them. Read ADR-0023 before relying on the clause below.
>
> Pointer added by the orchestrator at 1c-a's integration: `docs/decisions/**` is
> orchestrator-owned apart from a packet's own new ADR, so the writer could not add it. A
> ratified ADR amended with no back-reference leaves every reader on the unamended rule —
> the same stale-pin failure this program hit three times on 2026-07-28 alone.

## Context

The canonical package is the sole application desired-state authority, while
PostgreSQL kernel migrations already own the platform plane. Ordinary modules
need typed relational storage without creating a second manifest, a private
gateway, per-module SQL, or an ambiguous second schema owner. Additive changes
also have to coexist with release-pinned old and new requests, human-controlled
activation, forced RLS, crash recovery, and future generated-storage promotion.

The storage-topology debate converged on 2026-07-22. Its verdict is binding for
this ADR: generic interpretation, exclusive non-overlapping desired-state
ownership, dedicated typed tables at launch, pairwise hermetic compilation,
materializer-side live-root validity, accounted additive closure, versioned
two-class preparation, compiler-derived conformance, and three serial proof
packets. This ADR records that decision; it does not reopen the debate.

G2-P2a checks in a contract candidate and compile-only definitions. G2-P2b
must prove materialization against PostgreSQL. G2-P2c must prove the identical
candidate through generic Q0/O0 runtime and trust journeys. Only then may
Freeze F be ratified.

## Decision

### Exclusive desired-state ownership

The database has two disjoint planes and exactly one desired-state authority
for each object.

| Plane | PostgreSQL schemas and objects | Exclusive desired-state owner | Evidence owner |
|---|---|---|---|
| Kernel | `platform`, `north_star_internal`, and every checked-in kernel function, role, grant, policy, table, index, constraint, trigger, sequence, and default | the one ordered checked-in kernel migration stream | kernel migration ledger plus kernel snapshot verifier |
| Managed module | `north_star_module` and every compiler-mapped module table, column, index, constraint, policy, grant, ownership fact, function, trigger, sequence, and default | the content-hash-verified canonical release artifact reachable from a persisted release/receipt chain | materializer ledger and catalog, which are evidence only |

The schema sets are disjoint. A checked-in kernel migration cannot create or
alter managed-module business objects, and a compiled module transition cannot
create or alter kernel objects. Ledger or catalog rows never become semantic
desired-state authority.

One ordering discipline covers both producers. Kernel migrations and module
materialization take the same database-scoped advisory-lock namespace and
monotonic ordering key. A running operation finishes; queued kernel migration
work then has priority over new module preparations. A materialization queue
cannot continually reacquire the lock ahead of a waiting kernel migration.
Within module work, generation and transition element order are deterministic.
P2b must freeze the concrete lock key, timeout, retry, and starvation evidence.

Only `north_star_module_materializer` may execute managed-plane DDL or write its
execution ledger. It is structurally unreachable from Query/Operation
gateways, runtime pools, agent tools, policy evaluators, and trust callbacks.
Long backfills execute through a separately authorized tenant/environment
mutation path, not through the DDL role. `north_star_module_runtime` is
DML-only. Neither role, nor any application role, is superuser or has
`BYPASSRLS`.

### Versioned cross-plane provider ABI

`northstar.postgresql-module-provider-abi/v1` is the launch ABI between kernel
migrations and managed-module generations. While any module generation depends
on it, a kernel migration may not incompatibly change:

- `tenant_id` and `environment_id` as the leading columns of every primary
  key, unique key, foreign key, RLS predicate, and service scope;
- trusted-context functions
  `north_star_internal.trusted_tenant_id()` and
  `north_star_internal.trusted_environment_id()`;
- the materializer and runtime role identities and their separation;
- forced-RLS policy semantics; or
- the RLS/grant template: forced RLS, conjunctive trusted tenant and
  environment predicates, and only `SELECT`, `INSERT`, and `UPDATE` grants.

An ABI change requires a versioned kernel migration, new compiler/provider
support, coexistence proof for every depending live generation, and an
activation blocker for unsupported combinations.

### Canonical storage and representability

Every applicable active v1 entity declares a non-null `storageClass`.
`dedicatedTable` is the only supported launch class. A missing or null class
fails `COMPILER_STORAGE_CLASS_REQUIRED`. `generatedTyped` parses, normalizes,
and round-trips, then fails `COMPILER_GENERATED_STORAGE_UNSUPPORTED`.

Promotion is reserved only by capability ID
`northstar.storage:capability.promote-storage-class` and invariant
`northstar.storage-class-promotion-invariant/v1`: canonical identity and
gateway contracts survive promotion, the physical locator may change, and an
eventual dedicated name is deterministic from canonical identity. The reserve
round-trips and fails `COMPILER_STORAGE_PROMOTION_UNSUPPORTED`. V1 defines no
prepare, catch-up, dual-write, cutover, rollback, or other executable promotion
phase.

The compiled storage target derives record identity (`uuid`), optimistic
revision (`bigint`, initial value one), archive representation (nullable
`archived_at`, excluded by default), field defaults/read semantics,
tenant/environment-qualified uniqueness, case-insensitive normalization and
collation, restrict-only foreign-key actions, and search/index mappings.
Unsupported gaps fail compilation; runtime or provider code cannot invent
them.

### Physical mapping and naming

`northstar.physical-mapping/v1` owns PostgreSQL names. The compiler computes a
domain-separated SHA-256 digest over object kind and canonical identity,
encodes it as lowercase unpadded base32, and prefixes it with `nsm_t_`,
`nsm_c_`, `nsm_i_`, or `nsm_k_`. Every emitted identifier is explicit and at
most 63 UTF-8 bytes. Lowering is independent of authored collection order and
projection schedule.

The storage artifact persists reverse-mapping records containing canonical ID,
object kind, physical name, shape fingerprint, storage domain, and mapping
version. One physical name maps to one canonical object and compatible shape.
Collisions, identifiers over 63 bytes, and incompatible reuse fail stable
compiler diagnostics. Neither labels nor mutable slugs participate in naming.

`northstar.storage-target-payload/v1` freezes an exhaustive canonical field
type to PostgreSQL table:

| Canonical field type | PostgreSQL type |
|---|---|
| Boolean | `boolean` |
| Date | `date` |
| UTC instant, second/millisecond | `timestamp(0/3) with time zone` |
| Offset-preserving datetime, second/millisecond | `text` with compiled validation |
| Enum | `text` with compiled option validation |
| Exact decimal, money, quantity | `numeric(precision,scale)` |
| Canonical integer string | `numeric` |
| Text | `varchar(maximumLength)` |
| Local wall time, second/millisecond | `time(0/3) without time zone` |

Changing any row is a storage payload/version evolution, not provider choice.

### Transition envelope v1

`northstar.storage-transition-envelope/v1` supersedes the provisional
pairwise transition payload. It is the only current transition authority:
current compiler and release-diff paths emit and accept only envelope v1.
Accepted G1 canonical definitions and storage targets may be adapted forward
into envelope v1, but there is no callable provisional payload emitter,
payload kind, schema, or parallel transition authority. The resulting G1
vertical release-root and v1-to-v2 diff golden migration is deliberate
forward migration of provisional evidence under verdict A7, not a G1 reopen.

The compiler remains hermetic and pairwise. `CompilerInput` contains at most
one verified `expectedActiveRelease`; it never contains a live-root union,
database handle, tenant record, activation pointer, or catalog observation.
The envelope binds exact from/to definition, release, storage artifact, and
semantic digests.

Each element has a closed kind, stable content-derived identity, declared
dependency element IDs, preparation validity, coexistence impact, semantic
effect, data effect, operational risk, physical object name, managed storage
domain/generation, and tenant/environment scope. Elements have one total
order: dependencies first, then element-ID code-unit order. Unknown kinds fail
closed.

The three classification axes are independent:

- semantic effect: `none`, `additive`, or `tightening`;
- data effect: `none`, `catalogOnly`, `rowMutation`, or `dataScan`; and
- operational risk: `none`, `boundedCatalogLock`,
  `onlineStrategyRequired`, or `longRunning`.

Preparation validity is independently `preApprovalInert`, `inAttemptOnly`,
`deferredOnlineFamily`, or `deferredTightening`. An index is pre-approval inert
only on an object introduced by that same plan. An index on an existing
populated table requires the deferred online-index family. `NOT VALID`
constraints already constrain new writes and therefore run in-attempt while
affected writers are live. Constraint validation and duplicate-detection scans
are data scans, never pre-approval inert. Retype and rename-as-add are
unsupported with distinct diagnostics.

### Compatibility and tightening

Every closed element kind carries explicit old-read, old-write, new-read, and
new-write compatibility. The v1 matrix is:

| Kind | Old read | Old write | New read | New write | Admission |
|---|---|---|---|---|---|
| Create table | not applicable | not applicable | compatible | compatible | additive |
| Add nullable/read-fallback column | compatible | compatible | requires fallback | compatible | additive |
| Index on a same-plan object | not applicable | not applicable | compatible | compatible | additive |
| Index on an existing object | compatible | compatible | compatible | compatible | deferred online family |
| Backfill | compatible | compatible | requires fallback | compatible | additive but in-attempt mutation |
| Add FK or `NOT VALID` constraint to an existing table | compatible | may reject | compatible | compatible | blocking while affected writers are live |
| Validate constraint or scan for duplicates | compatible | compatible | compatible | compatible | deferred tightening/data scan |
| Tighten `NOT NULL` | compatible | may reject | compatible | compatible | blocking while affected writers are live |

Required fields on an entity created by the same plan are storage `NOT NULL`
immediately and have coexistence impact `none`: no old writer exists. Required
semantics distinguish new-write-required from read-non-null. An
`old-writes-may-reject` cell is a blocker while any affected writer root is
live; it is not executable additive work. A required field added to an
existing physical table is instead stored nullable with declared-default or
coalesce-at-read semantics, followed by a dependency-ordered deferred
`tightenNotNull` element and tightening debt. A shape that cannot preserve
correct residual-row reads is rejected.

Tightening scope comes from the physical table's actual reader/writer roots in
compiled releases, never package provenance or first-party lineage. Every
deferred tighten creates `northstar.tightening-debt/v2` with element ID,
the pairwise blocking old-release root, separately attributed prior and
candidate reader/writer identities, owner, prerequisites, admission
consequence, and an explicit rule that the materializer resolves the
active-plus-non-terminal-preparation live-root union. `CompilerInput` remains
pairwise. Outstanding debt blocks tenant-accessible module creation until the
cleanup/tighten family ships and the union of live roots is revalidated.

### Backfill admissibility

`northstar.backfill-admissibility/v1` permits a backfill element only when
every residual unbackfilled row is correct for new-release reads through a
declared default or coalesce-at-read rule. Completeness is never load-bearing
in v1. Backfills are tenant/environment-scoped, stable-key checkpointed,
idempotently reconcilable mutations with explicit old-writer race handling.
Any future storage constraint depending on completion belongs to the tighten
generation and revalidates completeness under the union of live roots.

### Versioned preparation extension of G1-P4b

The two-class protocol is a versioned extension, not a reinterpretation, of
the accepted G1-P4b activation contract. P2b/P2c must introduce
`northstar.transition-compatibility-policy/v2` and executor applied-state
evidence v2. V1 activation policy/evidence cannot accept this split.

Applied state is two-dimensional:

- schema elements may become catalog-verified `APPLIED` before approval only
  when classified `preApprovalInert`; and
- data elements remain `PENDING_IN_ATTEMPT` and execute and verify inside the
  uniquely claimed, human-approved activation attempt.

Preparation and pointer CAS remain separate transactions. Receipts bind the
exact pair, generation, prepared-subset digest, and remaining-plan digest. The
approval diff discloses per-element applied versus pending state. Immediately
before CAS, the materializer recomputes live-catalog state and emits one
`READY_TO_SWAP` receipt over both digests. That pre-CAS receipt gates CAS.

Post-swap module-schema verification is observational and cannot move the
pointer. Adding it to the accepted 0005 verification receipt requires a future
checked-in kernel migration, receipt/check-constraint version bump, and
`verification_version` bump; P2a does not alter 0005. Existing post-swap
verification remains pointer read-back, artifact availability, and kernel
invariants until that migration lands.

Preparation initiation is bound from day one to the existing 0005 persisted
executor-authority and release-activation-control event streams. Classification
answers what may run; those authority events answer who may cause it. A
compiler, author, gateway, or AI cannot initiate materialization by possession
of artifact bytes.

### Live-root validity and resource governance

The materializer, never the compiler, validates every prepared or executable
element against the union of live roots in an environment: active pointers plus
all non-terminal preparations. Element identity is the convergence key;
byte-identical elements CREATE-converge idempotently. A conflicting shape
fails closed.

The live closure is maintained incrementally with root-to-element membership
and generation-bound reference counts, plus periodic full-catalog
reconciliation. Prepared candidates have governed retention and expiry.
Suspending a tenant does not discard its live roots. Decommissioning requires
the separately governed lifecycle to prove no live request or recovery root
remains. Ancient-root tenants use an explicit migrate-or-isolate decision;
the materializer never silently removes an active root from the union.

Preparation has quotas for queued candidates, object count, catalog growth,
lock time, scan work, and tenant-scoped mutation work. Exceeding a quota pauses
or rejects preparation with evidence; it never weakens classification or lets
preparation starve kernel migrations.

### Accounted additive closure and provenance

Managed-module drift means accounted additive closure, not snapshot equality.
Every table, column, sequence, default, constraint, index, policy, function,
trigger, ownership fact, and grant in every non-system schema is covered by
exactly one object-level verifier. Unknown object kinds and zero or multiple
verifier ownership fail closed. Kernel snapshot equality explicitly covers
both `platform` and `north_star_internal`.

A managed surplus object is accounted only when expected shape is recomputed
from content-hash-verified artifact bytes reachable through a persisted
release or receipt chain. Materializer ledger shape columns are never trusted
as semantic proof. The materializer alone writes its ledger. Drift evidence
also reports outstanding tightening debt and the live roots that keep each
object admissible.

*Amended 2026-12-20 (STORAGE-RETIRE-1).* A preparation commits its inert DDL
with its generation, and nothing drops it. The persisted receipt chain above
therefore includes a **retired generation**: state `PREPARED` or `EXPIRED`,
its target no accounted root of its scope, and no generation for that target
ever entered an attempt (so none of it was ever live). Its target is loaded
through the same verified artifact reader, and its manifest root must equal
the root the generation recorded. Each object it explains is optional and,
when present, must have exactly the shape that plan gives it, merged with the
accounted roots as two live roots merge. A name an accounted root claims with
another shape stays the accounted root's, and preparing over it is refused
(`INERT_STORAGE_CONFLICT`) before anything is staged. Nothing is accepted by
name pattern, and the surplus check stays on. Retired objects are accounted,
never removed: dropping them would need the destructive statement this ADR
refuses.

*Amended 2026-12-20 (STORAGE-RETIRE-2).* Retired plans of **every** scope are
accounted, because managed tables are shared. "Never live" also asks the
activation history: a target that history shows was swapped in (or may have
been) is never retired. The explained set is the retired plan's whole target,
not only what its generation applied. A plan this code can no longer read
explains no shape; the objects its own generation recorded as applied are not
surplus for anyone else, a change that names one of them is compared with it,
and it does not abort the other plans' accounting. A preparation is a live
root unless it can never go live: no approval exists, its generation is
EXPIRED (it can never enter an attempt) and lapsed past its own recorded
expiry or belongs to a withdrawn or lapsed staff review, and no activation
ever swapped its target in. The staff worker expires a review's generation
only under the request rows' lock, after reading that no approval holds them,
so an approval and a lapse never both commit. A refused change can be revised and go live.
(1) An enum-domain check keeps the options only retired plans name, so a later
widening writes the union of the live check and the target. The check accepts
exactly that union and nothing else. No option any live root admits is ever
dropped, and the released application alone decides what a person may choose.
(2) A record type proposed again over a table a refused change staged
converges to the new layout additively, but only while the table is provably
never live and empty (`pg_relation_size` zero, read again under ACCESS
EXCLUSIVE before any ALTER), and only over plans every generation of which is
EXPIRED. A PREPARED generation may be another company's design between staging
and its preparation row, so it is accepted as it is and never acted on;
options are abandoned only from EXPIRED plans too. Missing columns are added, the
search key is rebuilt (its generated column dropped and added again: no data,
but a dropped column counts toward PostgreSQL's 1600), requiredness follows the
target, and leftover columns become optional; nothing that holds data is
dropped or retyped. Otherwise the preparation is refused with a sentence that says what
to do. (3) The same label with another type is still the same physical name,
so it is refused. **A refused change's relaxation stays in the database.** A
`DROP NOT NULL` or a widened enum check that preparation applied to a live
table before approval is the merged shape from then on, and nobody re-tightens
it. The database is then only a second guard, and the application refuses a
missing required value or an undeclared option on every writer.

### Complete destruction rejection

The ordinary operation algebra exposes create, update, archive, and restore,
including the same lifecycle quartet for parent-scoped children. Delete,
purge, destroy, destructive renderer forms, and module-specific execution code
fail compilation. The storage renderer allowlist additionally rejects
`ON DELETE CASCADE`, delete-capable triggers or rules, `TRUNCATE`, partition
removal, and destructive DDL over business data. The grant template contains
no `DELETE`. A future retention purge requires its own ADR and capability.

### Compiler-derived module conformance

Applicability derives from canonical object kind, lifecycle, relation
ownership, field declarations, and compiler support status, not a package
author's projection list. Every applicable active entity, including a
parent-scoped child, must have:

- supported storage;
- Q0 get, list, search, and resolve;
- O0 create, update, archive, and restore;
- list, record, and form `SurfaceDefinition` roles;
- agent discovery/lazy contract coverage;
- a reporting projection with canonical lineage; and
- verification coverage including per-entity recovery evidence.

The reporting family is a new projection family under projection
compatibility's `newFamilyOrPayloadVersion` rule.
`requiredProjectionFamily('reporting')` resolves to it. Search is introduced
only by canonical language `v1` with normalization profile
`northstar.normalization/v1`; `v0-experimental` is not silently widened.
Missing entity/family coverage fails a stable diagnostic naming both.

The runtime design remains one generic interpreter of compiled projections.
No module-specific Q0/O0 handler, SQL, route, tool, kernel branch, or registry
is emitted or admitted.

*Amended 2026-12-22 (STORAGE-ON-1).* Two companies share the managed tables, so
one company's plan must not stop another's. A live root that has not run its
go-live is **pending** on what its own plan leaves to it: checks, foreign keys,
indexes, folded columns and the search key's segments. While no root that ran
its plan declares such an object it may be missing, for every company, in a
preparation and in the final check of an attempt. One that is there is compared
with its design. An object a recorded step applied, and everything of a release
that is or was live, may never be missing. A plan that entered an attempt and
never switched explains the columns it added, and its rules only where they
stand on columns no live design names; every kind so admitted accepts an empty
value. An index that is not unique enforces nothing and is explained over any
column. A design that names such a column with other rules is refused. A rule on a
live column and a column a backfill wrote stay unaccounted. A platform upgrade's
generation is EXPIRED only once the live fence has moved past it. Nothing is
dropped.

*Amended 2026-12-22 (ROLLBACK-DRIFT-1).* "Roll back" drops nothing, so a release
that was live and no longer is leaves storage no live design names. Its own
recorded plan explains, for every company: a record type no live design has;
on a live table an optional or generated column, an index that is not unique and
a rule that admits an empty value because of such a column; extra search-key
segments; and a live required column it made optional. It never explains a
missing object, a required column, or any other change to a live design's own
object; those are refused, and the company's own release is named (another
company's never). A design that gives such a name another shape is refused.
Nothing is converged over or dropped. Every lock inside a go-live waits five
seconds; a busy step releases the storage lock and is tried four times.

*Amended 2026-12-27 (ROLLBACK-DRIFT-2).* Such a plan also explains the check of a
date-time field, and the choices (a lifecycle's stages among them) it added to a
list a live design has: the shared check holds the union, exactly rendered, of
what live and past plans name, and a widening keeps it. A choice no stored plan
names, and a check without a live choice, stay refused. The application, not the
check, refuses a choice the live design does not have. A step that still meets a
busy table after four tries leaves the change approved: it is waiting, never
counted as a failure. What a change brings back is found once, when it is
drafted, and stored beside it as `returning`.

## Consequences

- P2a proves deterministic representability and compiler rejection only; it
  does not prove DDL, backfill, forced RLS, old/new serving, crash recovery, or
  activation.
- P2b owns materializer roles, ledgers, provider execution, locking, live-set
  reconciliation, drift verifiers, and PostgreSQL evidence.
- P2c owns the generic runtime interpreter, release-pinned Q0/O0 coexistence,
  same-DTO/trust journeys, and final Freeze F ratification evidence.
- A P2b/P2c defect may amend this candidate before any external module consumer
  exists. Any amendment produces new versioned bytes and fresh review.
- Online indexing, executable generated storage/promotion, destructive cleanup,
  multi-node coordination, and disaster-recovery drill remain deferred with
  typed unsupported status.

## Ratification protocol

ADR-0011 and Freeze F are candidates at G2-P2a. They become ratified only when
P2b proves the exact compiled candidate's storage mechanics and P2c proves the
same candidate through generic Query/Operation, trust, and two-tenant/two-root
coexistence journeys. P2a must not be cited as provider or runtime evidence.
