# BILLING-BINDINGS-1A — an owner binds a rate plan to a record type they built, and Generate charges drafts onto their invoice

Status: BUILT

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47615433184

Tier Critical by content (money documents, grants, person confirmation); no §4 Critical path touched. Design `docs/design-notes/BILLING-BINDINGS.md` (VERDICT BUILD, charter notes 1-3). Closes the bindings item of `RENTAL-CUSTOMIZE-GAPS.md` (audit branch, not merged). No migration, no reader rung, no new shard. Stops taken: none.

## Claims

1. `bindRatePlan` (strict v6 member, `packages/customization/src/billing-binding.ts`, apply `apply/billing-binding.ts`) writes, byte for byte, what the edited fixtures write: the header binding (A1, `roleBindingAuthored`) and the three drafts shapes (A3, `billingDraftsAuthored` `{}`, waiver + lines, tax + posting + lines), with exactly Name and Line number relaxed.
2. Dedicated grants: the quote reads under its own copy of the type's read grant and Generate creates under its own copy of the invoice's create grant; reusing either never compiles (controls).
3. Company: the quote reads exactly one company; Generate prices a South record from South's rate table and drafts it into South (A6, PostgreSQL).
4. A person confirms publish, override, assign and Generate (`humanRequired`, tier o1); an assistant Generate without a confirmation grant is refused by the runtime (A14, PostgreSQL).
5. Apply-accepted implies compiled (A8), including a typed customer code with drafts, which apply refuses.
6. Refusals in plain words, one case per reachable row: R1-R5, R8-R10, R12-R17, R16 at save (`CustomizationService.draft`), R18 at the parser. R6/R7 belong to 1b; R11 is unreachable through Customize (no member sets a default on a line classification) and stays covered by `supply-seam-no-default`.
7. Recorded IDs (`ids`, stem) are bound once by `preparePatchForRecording` and replayed verbatim; a retired billed type is RETIRED_TARGET, a taken recorded ID is ID_COLLISION (A9).
8. The preview (`render.ts`) names what is billed, the four actions, the two relaxed fields and who can use them: the release's staff roles with all permissions, read from the normalized release (charter note 2; asserted on a release with Admin and a listed role).
9. `draftLinesProblem` moved from the compiler to `canonical-model/src/open-item.ts`; the compiler imports it (one function, two callers).

## Decisions

- Charter note 3 finding: binding onto an invoice type that is already live is refused by the storage planner (`COMPILER_STORAGE_RETYPE_UNSUPPORTED` on Name: presence is part of a column's shape; `relaxNotNull` covers links only). Per design §1.1 and ADR-0066 this is a re-baseline, not a transition; the unit test pins the refusal and that a fresh lineage compiles. Owners bind in the change that creates the invoice type, or on a reset dev tenant.
- R14 runs before R3 so a timing change on a bound version hears the timing sentence (charter note 1).
- The member always writes `arrearsSource {kind: agreedInterval}`; `bindPlan` gained an optional `arrearsSource` argument for the A1 oracle (existing callers unchanged).
- Plan, version, component, role and tax-code keys follow the billing schema's key rule (plan IDs such as `agreement-weekly` are not canonical IDs); record type, field and relation IDs are canonical.
- The terms field is created through `addField` (field, list column, get selection) and widened to 4000; the fixtures create it the same way.
- Extra plain refusals beyond the table: an optional quantity, a zone not spelled canonically, a timing key naming no component.
- Drafter: dated exception (`DRAFTER_EXCEPTIONS.bindRatePlan`, 2026-12-06, owner BILLING-BINDINGS slice 2) exactly as §11; teaching it needs slice 2's catalog (no target lists rate plans today). `CUSTOMIZE_BILLING_BINDING_INVALID` is not drafter-repairable until then.
- A9 cases live in `test/unit/billing-binding-customize.test.ts` (the design named a file that does not exist) plus the registry case in `customization-upgrade.test.ts`.
- The A14 assistant case is a PostgreSQL subtest through the operation gateway on the AGENT channel (the session issues `issueOrdinaryGrant` for `humanRequired`), not a full session run.
- Bridges: `test/evidence/BILLING-SUPPLY-SEAM.expected-red.json#supply-seam-no-default` re-pointed at the moved function; one `describe` case in `customize-screen.ts`; `billing-drafts-world` exposes `relation` and `company`.
- The PostgreSQL file joins shard postgres-52 (240 s + 200 s estimate, local 106 s); no new shard.

## Controls

`test/evidence/BILLING-BINDINGS-1A.expected-red.json` (7): `bb1a-quote-grant-reuses-read` -> A1 compile; `bb1a-generate-grant-reuses-create` -> A3 equality and compile; `bb1a-quote-any-company` -> A6 PostgreSQL; `bb1a-text-customer-with-drafts` -> A8; `bb1a-preview-roles` -> A7 preview; `bb1a-replay-rederives` -> A9; `bb1a-generate-confirmation-none` -> A14 PostgreSQL. Changed: `supply-seam-no-default` (re-pointed). CLASSIFIED (migration-targeted entries) unchanged at 575: no entry targets `db/migrations`.

## Gates

- Full CI on `ef27ee61a`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47615433184 (green).
- Expected-red controls on CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47615431499 (evidence.yml, head `ef27ee61a`): all eight (`bb1a-*` and `supply-seam-no-default`) killed with the declared reason and restored green.
- CI files mode on `04963420f`: [PostgreSQL billing-binding-interval, billing-drafts, engine-role-binding, billing-supply-posting, billing-supply-tax](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47614076802) and [open-item-taxed-posting, billing-binding-customize, customization-upgrade, integration engine-role-binding, compiler billing-supply-seam](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47614078435): all green.
- Local: tsc, eslint, prettier, `check-expected-red.sh` (validate, and all 8 controls reproduced and restored), the billing PostgreSQL file (Docker), 74 + 153 affected unit, integration and compiler cases. `pnpm preflight`: 13 of 14 steps green; `lock-observability` fails only because this sandbox runs as root, so its "unwritable" lease path is writable (environment, not this change).

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, then `corepack pnpm dev` (a fresh dev tenant).
2. `corepack pnpm customize draft apps/api/scripts/examples/service-billing.json` (one change: client, service order, invoice with lines and its open-item role, a daily rate plan, and the binding). The printed diff includes: Bills “Service order” under rate plan “service-day” version 1, from the agreed “Starts at” to “Ends at” (America/Edmonton). Adds actions “Publish prices”, “Override price”, “Assign price” and “Generate charges” (drafts “Invoice”). Makes “Name” on Invoice and “Line number” on its lines optional ... Who can use them: “Admin” (all permissions) ... A person confirms each of these actions ...
3. Open Customize in the app: the change is listed as “Grouped changes”; Approve, then Activate (or `customize approve <id>` and `customize activate <id>`).
4. Save the last member of that file (the `bindRatePlan` object) alone as `bind.json` and `customize draft bind.json`: refused with “Service order already bills under rate plan service-day. Changing a binding is not available yet.” Add `"ids": {}` to it: refused with “Billing IDs are assigned when the change is saved.”
5. Automated: `node --import tsx --test test/unit/billing-binding-customize.test.ts` (31 cases), and with Docker `node --import tsx --test test/postgres/billing-binding-interval.test.ts` (Generate drafts an unnamed invoice with unnumbered lines at 210.00; South is priced at 280.00 and drafted in South; the assistant path is refused without a person's grant).

## Owed

- Slice 2 (drafter and `targets.ts` catalog) removes the drafter exception; §11 allows the exception only because slice 2 is chartered with 1a. Then 1b (possession, after BOOKING-SLOT), 2b (who-can picker, before staff use), the rebind design.
- Binding onto a live invoice type: a plain message instead of the compiler's retype diagnostic, and before the first tenant a field `relaxNotNull` transition (add to the §15 one-way doors).
- The generated actions carry no label and no record-page button in 1a; Generate is reached through the operation gateway and the assistant (person-confirmed). Filed.
- A13 discovery flips when the audit branch's discovery test merges. A read is recommended after merge (wider grant, wrong amount, crossed company).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-BINDINGS-1A","base":"034651109402458fb37822325948256ceb9a3916","head":"e2dc13c770cf07a4d822dce1569d6bcef76f12c3","changedPaths":["apps/api/scripts/examples/service-billing.json","apps/web/src/customize-screen.ts","docs/design-notes/BILLING-BINDINGS.md","docs/execution/packets/BILLING-BINDINGS-DESIGN.md","docs/execution/reviews/BILLING-BINDINGS-design-confirm.md","docs/execution/reviews/BILLING-BINDINGS-design-read.md","package.json","packages/canonical-model/src/open-item.ts","packages/compiler/src/billing.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/billing-binding.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILLING-BINDINGS-1A.expected-red.json","test/evidence/BILLING-SUPPLY-SEAM.expected-red.json","test/helpers/billing-drafts-fixture.ts","test/helpers/billing-drafts-world.ts","test/helpers/reachability-producers.ts","test/helpers/role-binding-fixture.ts","test/postgres/billing-binding-interval.test.ts","test/unit/billing-binding-customize.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts"],"symbols":[{"path":"packages/customization/src/billing-binding.ts","name":"BindRatePlanSchema"},{"path":"packages/customization/src/billing-binding.ts","name":"deriveBindingIds"},{"path":"packages/customization/src/billing-binding.ts","name":"recordBindingIds"},{"path":"packages/customization/src/billing-binding.ts","name":"authoredBindingIdsProblem"},{"path":"packages/customization/src/apply/billing-binding.ts","name":"bindRatePlan"},{"path":"packages/canonical-model/src/open-item.ts","name":"draftLinesProblem"}]}
```
