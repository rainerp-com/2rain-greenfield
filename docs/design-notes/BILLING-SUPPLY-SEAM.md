# BILLING-SUPPLY-SEAM (X1) · A supplied draft line carries its posting role and its tax code

Design note, lane P, 2026-11-28, from `origin/candidate/TRAIN-AH` ca1af5d97 (BOOKING-2, LINE-ROWS-1, TAX-2 s2, BILLING-1 s3b,
G12 s1). Closes G12 amendment 5's open half (G12-design-read, G12-s1-review "supply API carries a role per line: NOT APPLIED")
and TRAIN-AH union note a ("a billing draft on a taxed type cannot be issued"). Gate: G12 slice 4 and any shipped posting
declaration wait for this. Paths: X = packages/postgres-provider/src/open-item-capability-executor.ts, G = billing-generate.ts,
C = packages/compiler/src/billing.ts, M83 = db/migrations/0083_ledger_open_item_post.sql.

**Most general form (rule 17).** "A supplier engine that drafts lines onto a declared document writes every line
classification the document type declares (today the posting role and the tax code), each taken from the supplier's own
release declaration by stable ID or from a stored field of the record it bills, and the document core refuses a supplied
line that leaves a declared classification blank, outside its allowed set, or names one the type cannot store." Users
unchanged: Billing (rental rent vs damage waiver vs fuel, handyman labour vs call-out fee, distributor service fees, logistics
storage, fabrication progress lines after X8) and lane D's X5 document generation (job/quote to invoice, claim to credit),
which uses the same supply API. Narrower on purpose: exemption fields are not supplied (a supplied line is fully taxed by
its code; an exempt component takes an exempt code), and the tax code is checked against the catalog at issue only.

## 1. The supply API (engine-neutral, X `SuppliedDraft` / `writeSuppliedDraft`)

- Each supplied line gains `roleId?` and `taxCode?`; the draft gains `tax?` (the issue binding's `DocumentTaxBinding`, the
  same compiled block the issue reads; `item.posting` is already on `item`).
- Posting with `lineRoleFieldId`: `roleId` must be in `allowedRoleIds`, else `openItem.supplyRoleInvalid`; written to the
  line's role column. No line role field (no posting, or a posting with one account): a given `roleId` refuses
  `openItem.supplyRoleUnbound`, never dropped (a damage-waiver role silently booked to the default is the harm).
- Taxed type: `taxCode` must be non-blank and match the catalog grammar `^[A-Z0-9][A-Z0-9_-]{0,31}$`, else
  `openItem.supplyTaxCodeMissing`; written to `lineTaxCodeFieldId`. Untaxed type: a given code refuses
  `openItem.supplyTaxCodeUnbound`.
- Issue is unchanged and stays the authority: M83:262-265 refuses a blank or foreign role, X:924 a blank code, TAX-2 an
  unknown code (`tax.codeUnavailable`). The supplied fence (line revision, X:1149) already freezes what was supplied: a
  person who retypes the role or code makes the line `openItem.lineSourceChanged`, so the supplier's values are the issued ones.

## 2. Billing's declaration (`bindings.drafts.lines`, C `billingDraftProblem`)

`drafts: {generateOperationId, documentEntityId, lines?: [{componentId, roleId?, taxCode?: {code} | {fieldId}}]}`, at most 32,
one per component. Compile refusals (BILLING_DRAFT_TARGET_INVALID with a named message):
- an unknown or repeated `componentId`;
- document posting has a line role field: every component has a `roleId` in `allowedRoleIds`; no line role field: no `roleId`;
- document is taxed (`documentTaxes`): every component has a `taxCode`; `{code}` matches the grammar; `{fieldId}` is an active
  text field of the billed record's own entity (the evidence query's source). Untaxed: no `taxCode`;
- the written-field set gains the line role and tax code fields when supplied, so a required line code no longer refuses the plan.
**Reader rung:** a plan with `drafts.lines` claims a new surface rung (provisional 69, top + 1; integrator renumbers). Rung 68
strict-parses `drafts` and would refuse unnamed; rule 21(c): no preceding-binary proof (listed in FIRST-TENANT-OWED).

## 3. Generate (G)

Per charge line, the component's entry is resolved by `componentId`. `{fieldId}` reads the billed record's STORED value with
`revision = <reviewed revision>` before the draft is written; the existing source `FOR SHARE ... AND revision=$5` after the
header (G:470) proves it unchanged, so no lock is added and the lock order (header, sources, use cursors) stands. A blank stored
value refuses `billing.lineTaxCodeMissing`, nothing drafted. Never from the request input or the quote result. The charge-set
row is unchanged (no migration): the document line is where the role and code live.

## 4. Silent-harm risks (one discriminating red each, rule 24.4)

1. **Damage booked as rent** (amendment 5): FN with time 210.00 (`revenue`) and a waiver 21.00 (`other_income`) on a posting
   type with a line role field. A supply that drops the role leaves blank (issue refuses, loud) or, on a type without the field,
   books 231.00 revenue. Red: the issue entry is Cr revenue 210.00 / Cr other_income 21.00 (remove the role write: lines blank,
   or per-component lookup replaced by the first component: 231.00 to one role).
2. **A role the type cannot store dropped**: compile refuses `roleId` without a line role field; runtime `supplyRoleUnbound`. Red.
3. **A control or tax role supplied** (role.receivable): `supplyRoleInvalid` before insert. Red.
4. **Tax code from the wrong place**: from the release plan or a revision-fenced stored field only. A contract retyped from
   `GST_PST_BC` to `GST` after drafting moves the source revision: issue refuses `lineSourceChanged`. Red.
5. **Taxed billing draft issues untaxed**: cannot (X:924 refuses a blank code); the positive test issues 210.00 + GST 10.50 = 220.50.

## 5. Questions for the design read

1. A later release changes a component's role or code: unissued supplied lines keep the supplied values (the person issues what
   the line shows). Accept, or must Generate re-draft unissued lines whose plan digest moved? (Recommend: accept now; the plan
   digest is already in the charge set; a re-draft rule belongs to the plan-change packet.)
2. Is a literal tax code in a release plan acceptable (codes are tenant catalog data, checked at issue), beside the field form?
   (Recommend: yes, both; destination-based tax uses the field form.)
3. Posting + tax on one type stays refused until G12 s2; X1 tests tax + supply and posting + supply on separate types. Enough?
</content>
</invoke>
