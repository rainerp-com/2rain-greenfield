# G16-LINKED-READS — read a field through a to-one link, in the reader's company

Status: SKELETON (one consumer: validation rules). Gap G16 in
`notes/CROSS-BUSINESS-GAPS` (fab 4, log G16w, rep G23/G25). Critical: isolation.

## Shape

One operand, already in canonical v6: `{ kind: 'path', relationIds: [r], fieldId: f }`
(`formula-validation.ts`). `r` is an active `manyToOne` relation whose source is the
reader's record type; `f` is a public or internal field of the target. The skeleton
keeps one hop. The same operand is the input for the derived-value consumer
(`line-totals.ts` already parses `kind: 'path'` and refuses it) and for views
(`surface-presentation.ts`, "Related Address"). Most general form: **any to-one
link, any target ownership the platform can read safely, one resolver** shared
by every consumer; the consumer only says which operand positions accept a path.

## How compile resolves the path

`resolveValidationPath` (canonical-model) is the single resolver; Customize's
target catalog (`targets.ts` `relatedFields`), the AI drafter and the binder all
call it, so widening it widens all three with no new Customize member.

1. Relation active, `manyToOne`, source = reader. Target entity active.
2. Field active on the target, classification public or internal (never restricted).
3. The reader is the target's active q0 `get` with a boolean filter that selects `f`.
   - **Tenant-shared target** (item, party, price list, a `tenantShared` custom type):
     the get must have no `legalEntityScope` (unchanged).
   - **Company-owned target** (new): both the source and the target declare
     `companyOwnership: 'entityOwned'`, and the get has a `legalEntityScope` of
     cardinality `exactlyOne`.
4. `formula-validation-plan.ts` (compiler) then admits a company-owned target only
   when `resolveLegalEntityRelationSemantics(source, target) === 'sameEntity'`: the
   link's foreign key is `(tenant, environment, legal_entity_id, target id)`, so a
   stored link cannot point into another company. Otherwise it keeps refusing,
   "This related field requires a company-scoped read."

The binding (`BoundValidationPath`) is unchanged: no new projection key, so no
reader rung. The inherited-rule detector already compares the reader's
`legalEntityScope`, so a release that flips a target's ownership re-binds.

## How the runtime reads it (RLS and company scope)

Module RLS fences tenant and environment only (`module-storage-materializer.ts`);
the company is a predicate the interpreter adds. `loadFormulaPaths`:

- tenant-shared target: as before, by id, active only, `FOR SHARE`;
- company-owned target: requires the source to be company-owned and the relation's
  FK to carry `legal_entity_id` on both sides; the company is the **source record's**
  company (stored company on update via `readRecordCompany`; the authorized
  `systemInput` company on create), and the read adds `legal_entity_id = $2`;
- anything it cannot read stays out of `pathValues`, so the rule refuses with
  `MODULE_VALIDATION_OPERAND_UNREADABLE` (fails closed, announces itself).

The read grant is the target get's permission, checked under the current policy
epoch (`#authorizeValidationReads`) with no company argument; the company comes
from the record being written, which the gateway already authorized for its owner.

## Edge cases

| Case | Outcome |
| --- | --- |
| Link empty | operand absent → comparison `unknown` → the rule refuses (as today) |
| Target archived | archive predicate excludes it → unreadable → refused; `restrict` links also refuse at `requireRelationTarget` |
| Target in another company | `sameEntity` FK refuses the stored link; the company predicate refuses a read even if a link existed |
| Shared source → owned target | compiler semantics `null`, the link itself is refused; the resolver refuses too |
| Built-in company-owned target (PO, invoice) | stays refused: canonical has no `companyOwnership` on built-ins (narrow, slice 3) |
| Target value changes later | the rule runs on the source's writes only; a later limit cut does not re-check old jobs (by design, like every rule) |

## Silent-harm risks (with numbers)

1. **Crossed company.** Job in A (amount 500) linked to B's account (limit 1000): a read
   without the company predicate on a non-`sameEntity` FK admits 500 against B's 1000.
   Guard: `sameEntity` FK + `legal_entity_id = source company`. Test: refused, no row.
2. **Wrong company source.** B's job (500) against B's account (1000) must read in B,
   not the working/default company A; reading A finds nothing and would refuse a valid
   write (announces), but reading A's *same-id* row is impossible (ids are unique).
3. **Archived target admits.** Account archived with limit 10000: a read that ignored the
   archive predicate admits a 500 job against a dead account. Test: refused, no row.
4. **Restricted field leak.** A rule message differing by a restricted value would leak it;
   restricted fields stay unresolvable (step 2).
5. **Stale value under concurrency.** Limit cut 100 → 40 while a 50 job commits: `FOR SHARE`
   on the target row serializes the two, so the job sees 40 or commits before the cut.

## Slices

1. **s1 (this skeleton):** validation rules, one hop, custom company-owned → custom
   company-owned (`sameEntity`), plus tenant-shared targets (existing). Two-company PG test.
2. **s2:** derived values (`line-totals.ts` path operand: a line's price reads the linked
   item's list price), same resolver, same runtime read inside the derivation's write.
3. **s3:** built-in company-owned targets via the pinned family table (`LEGAL_ENTITY_RELATION_RULES`), and views (Related Address, list columns through a link) under the list's issued company scope.
4. **s4:** two hops (`relationIds.length` 2), each hop `sameEntity` or shared; X3 guards on transitions reuse it.

## Questions for the design read

1. Is the source record's company the right reader scope, rather than an issued
   per-company read scope for the target get? (Today the grant is checked without a company.)
2. Is `sameEntity` FK + predicate enough, or should the compiler also refuse a
   company-owned target whose get permission differs from the source's read permission?
3. On create, `systemInput` is trusted as the company before the insert: confirm the
   gateway authorizes it before `observeValidationRefusals` runs.
4. Should a cross-company link announce as `MODULE_VALIDATION_OPERAND_UNREADABLE` or
   as the FK's relation error (today: whichever fires first)?
5. Rule 12: no new Customize member (the drafter already offers related fields); is an
   eval case for a company-owned related field owed in s1 or s2?
