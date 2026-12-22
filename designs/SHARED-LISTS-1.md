# SHARED-LISTS-1 — a role held in one company and the records every company shares

Read on `packet/OWNER-REPAIR-1` (`48aeaf807`), base `817c849c7`; the other eight packets checked for overlap. By reading only: nothing was run.
"Shared record" = a record type with no company of its own: items, contacts (`party`), locations, tax codes, price lists, their lines, and owner-built types not marked company-owned (`packages/compiler/src/conformance.ts:38-48`, `:1024-1028`).

## 1. What exists today

The gap is real, but it is **three faults, not one**. Only the first needs a permission ruling.

**A. A shared read is allowed only to someone who holds the role in every company.**
- `packages/postgres-provider/src/current-policy.ts:470-476`: a read that names no company is allowed only if one membership has no company (`global`).
- Staff roles always have a company: `0118_staff_company_memberships.sql`, constraint `staff_assignment_has_company`. So "item read" in a staff role is a tick that does nothing by itself.
- A test holds this as today's truth: `test/postgres/staff-published-assignment-part-1.test.ts:690-756` (location, party and item lists each refused although the grant is there).
- One exception is already built: the list of companies returns only the companies the person holds it in (`current-policy.ts:447-468`).
- The technician in the repair journey **has** `item read` and `location read`, and the slip still says "a record you cannot open" (`test/helpers/owner-clicks-repair.ts:45-66`).

**B. One unreadable name refuses the whole list.**
- `packages/runtime/src/semantic-query-gateway.ts:2594-2630`: each link column asks for the linked type's list; a denial throws for the whole request.
- The list page can already carry on without figures it may not read (`withholding`, `apps/web/src/surface-runtime.ts:2851-2905`), but a link name is excluded on purpose (`apps/web/src/list-declaration.ts:971-1000`).
- On a record page the same denial turns the lines into a failed section (`apps/web/src/surface-composition.ts:927`, then `COMPOSITION_CHILD_FAILED`).
- The same lines of the gateway also ask **without the company** when the linked type *is* company-owned (a slip's link to its job). So a one-company role is refused a name it may open one click later. Figures and progress pass the company; link names do not. The query underneath already limits the join to that company (`module-runtime-interpreter.ts:14608-14611`).

**C. Home is refused for another reason.**
- Home asks "in which companies may this person read stock by location?" (`packages/domain/src/app/today.ts:131`, `posted_stock_balance_list`, permission `posted_stock_balance_read`). The technician does not hold it, so no company is offered and home says "Company access required" (`apps/web/src/surface-runtime.ts:1026-1036`, `apps/web/src/workspace-entry.ts:149-195`).
- Home never reads that stock list. Each tile checks its own permission and is left out if refused (`apps/web/src/surface-launcher.ts:434-520`).
- Fixing A alone would **not** fix home. The record's gap 1 puts them together; they are separate.

**What already protects one company from another (keep all of it):**
- Company-owned rows are filtered in the query itself, and refused if no company was issued (`module-runtime-interpreter.ts:17850-17975`).
- Totals over company-owned lines on a shared record are withheld unless readable (`authorizeRollups`).
- A role's permissions are sealed into its version (`staff_seal_role_grants`, 0118); a company manager can give only what they hold (`staff_membership_within_ceiling`, 0118); a role change is reviewed, and adds nothing until someone assigns the new version (`apply/staff-role.ts:1-14`). What a change removes is taken from holders at go-live (0217).

**What sits on a shared record and is therefore visible to whoever may read it:** contact: credit limit, credit hold, payment terms; item: standard cost and prices in three currencies. There is no hiding of single fields.

**Query check** (`apps/web/release/app.authored.json`): 46 of 190 queries name no company. All 46 are on shared types. One computes from company data: `party_credit_get` (what a customer owes in all companies). It withholds its figures when the reader's company list is limited (`packages/postgres-provider/src/credit-read-model.ts`, `RestrictedCompanyListError`).

## 2. Options for fault A

**Option 1 — automatic.** A role in any company that names a shared read may use it.
- Cost: a few lines in `current-policy.ts`, no migration.
- Breaks: existing roles already name these reads. On the day it ships, those people see more and nobody chose it. **Not allowed by the brief.**
- Goes wrong: a group with two shops; the technician of shop A opens Contacts and reads all of shop B's customers with their credit limits.

**Option 2 — a tick on the role: "Sees records shared by every company".** Off unless ticked. It opens only the shared reads the same role already names: a role with `item read` and no `party read` sees items, never contacts.
- Cost: one optional key on the role, one migration (three functions, no table), one reader rung, a small change in the policy check and the role form.
- Breaks: nothing for existing roles. Without the tick their permissions, and so their version number, stay the same.
- Goes wrong: an owner ticks it for a role that also names contacts and does not realise that means every company's contacts. The preview must say so by name.

**Option 3 — only the shared records this company has used** (an item on one of its orders, a contact on one of its invoices).
- Cost: a stored "used by company" link per shared record, written by every operation that links one, a backfill, and an index per type.
- Breaks: choosing a contact for the first time. A new customer has been used by nobody, so nobody in a one-company role can find them. "Not found" then leads to the same customer being typed twice.
- Goes wrong: shop A cannot see that the customer exists in shop B, creates a second one, and the credit check covers only half of what they owe.

**Rejected without a full option:** a second, business-wide membership with a small read role. The basic grants every role carries include "may read any company's scope" (`staff_selected_grants`, 0216), so it would remove one of the two locks on every company.

## 3. Decision

1. **Fix B and C first. They need no ruling and give nobody a new record.** A list opens and shows "not shown to you" where a name may not be read; home opens in the person's own company with the tiles they may open.
2. **For A, build Option 2** once the owner agrees. It is off by default, reviewed like any role change, and reaches a person only when someone who already has it (at first, only the owner) assigns the role.
3. Keep Option 3 as a later addition for groups whose companies must not see each other's contacts. Until then the answer for them is: do not name `party read` in that role. Fix B makes such a role usable.
4. The company-name fix in B (pass the company for a company-owned link) is not new access: the person holds that same read in that same company and can open the record.

Why the tick is one switch and not a list: the role already lists its reads one by one. A second list would let an owner choose "item read" and still have it not work, which is today's trap.

**OWNER questions**
- **O1.** Should a one-company role see shared records only when you tick it on the role (recommended), or automatically (Option 1)?
- **O2.** With the tick and "party read", a person sees **every** company's contacts, with credit limit and hold; with "item read", standard costs. Accept this, with a plain warning in the preview (recommended), or wait for Option 3 before contacts can be opened this way?
- **O3.** The ready-made Admin role, held in one company, has the same refusal. Leave it off (recommended; the owner can make a named role with the tick) or switch it on, which gives existing Admins more?
- **O4.** May a company manager who holds the tick give it to others in that company, as with every other permission (recommended), or only the owner?
- **O5.** AI employees: keep refused (recommended for now), or allow when both the AI's role and the person asking have the tick?

## 4. Build brief

Base branch: the batch that joins BATCH-251L and OWNER-REPAIR-1; if not joined yet, `packet/OWNER-REPAIR-1`. Line numbers above are from that branch.

### Slice 1 — lists open without the names (fault B). No migration, no permission, no grant. No OWNER answer needed.
- `packages/runtime/src/semantic-query-gateway.ts`, `authorizeSharedListProjection`, loop over `query.relationLabels`: when `targetDefinition.legalEntityScope` is set and the list has a `scope`, add `[scope.parameterId]: scope.members` to the decision, as the progress block above it does. No scope: unchanged, refused.
- `apps/web/src/list-declaration.ts` (`declaredListArguments`): accept `withoutLabels: ReadonlySet<queryId>`; leave out those relation and reference labels. `declaredCellText`: such a column reads "not shown to you", never the ID and never a dash (a dash means "none").
- `apps/web/src/surface-runtime.ts` (declared list reader, `WithheldFigures`): before the first read, ask `queryGateway.previewEligibility` once per distinct label query and withhold the refused ones. Asking first matters: a refused read writes a denial row, and this would write one per page view.
- `apps/web/src/surface-composition.ts`: the same for `rowLinkLabels` (`:927`), and for a header field whose linked record is denied (`:467-500`, today only `related` fields survive).
- A view that **sorts, filters or searches** by a withheld name keeps refusing. Otherwise the order of the rows would give the name away.
- Export: leave the column out and say so in the file's heading row; never an ID.

### Slice 2 — home (fault C). No migration, no permission, no grant. No OWNER answer needed.
- `apps/web/src/workspace-entry.ts`, `resolveWorkspaceEntry`: for a surface with `launcher`, offer each active company the company list returned and skip the authorization probe. All other surfaces keep the probe.
- The company list itself is limited to the person's companies, so no new company name appears. A role without `legal_entity read` still gets "Company access required".
- If no tile is left, say "Nothing here for your role yet. Use the menu." instead of an empty page (`apps/web/src/surface-launcher.ts`).
- Add one line to ADR-0037's 2026-09-15 amendment: a launcher is entered on company access, and its tiles check themselves.

### Slice 3 — the tick, engine side (fault A). Needs O1; O2 to O5 set its edges.
- `packages/canonical-model/src/schemas.ts` `staffRoles`: optional `sharedRecords: z.literal(true)`. Absent means today's bytes. Refuse it with `applicationPermissions: 'all'` (O3). Add an operation reader rung (next free after BATCH-251L's 143), declared as `declaresPermissionByName` is in `document-posting-engines.ts:298-301`.
- New `packages/canonical-model/src/shared-reads.ts`: `sharedReadPermissions(definition)` = active permissions with action `read` on a shared type, using the rule of `resolveLegalEntityFamily`, **without `legal_entity`**. The company list has its own rule; including it here would open every company's own record.
- `packages/customization/src/patch.ts` and `apply/staff-role.ts` (`saveStaffRole`): the optional key, and compare it in "already has exactly these permissions".
- `packages/postgres-provider/src/current-policy.ts`:
  - `CurrentPolicyPermissionBinding.sharedRead?: true`, set by `currentPolicyBindingsFromPermissions` from the new helper (four callers: serving, verification, customization, workflow).
  - The marker is an ordinary grant row: `northstar.runtime:permission.shared_records_read` on `northstar.runtime:scope.shared-records`.
  - In `evaluate`, when no company is named: allow if `global`, **or** if all hold: the binding is `sharedRead`; the input's `kind` is one of the read kinds (query, list relation, reference, related filter, search child, dependent read, figures, supply; never an operation or eligibility-of-operation kind); and one live membership holds both this permission and the marker **in the same role and company**.
  - Read the marker in all three grant readers: the per-decision SQL, `readLiveGrantsAtEpoch`, and `readPrincipalGrants` with `snapshotGrantRows`. Apply `grantCeiling` to the marker too, so an approved workflow gains nothing. Leave the AI branch as it is (O5).
- Migration (number at merge; 0219-0222 are taken in BATCH-251L), `CREATE OR REPLACE` from the latest bodies, no table, no new grant to any database role:
  - `staff_role_catalog` (0192): add the marker pair when `role.value->'sharedRecords'='true'`, then sort again by permission and resource in `"C"` order, so the version formula still matches `staff_narrow_role_holders`.
  - `staff_release_terms` (0217): a role with the tick needs an author who holds every named permission in every company (only the `scope.company IS NULL` case). Count the marker in `roleHolders`; today `NOT LIKE 'northstar.runtime:%'` would tell the reviewer "nobody loses anything" when the tick is removed.
  - `staff_role_holder_losses` (0207): the same exception; the caller passes the marker in `kept` when the tick stays.
- `customization-service.ts` `undelegablePermission`: the same author rule at draft time.
- An architecture test lists the queries that name no company but compute from others (`readModel`): today only `party_credit_get`. A new one must be added by hand with a test that it withholds.
- Change `staff-published-assignment-part-1.test.ts:690-756`: keep the three refusals for the role without the tick, and add the same role with it.

### Slice 4 — the tick, on the screen. After slice 3.
- `staff-role-selection.ts` (`composeStaffRole`, `StaffRoleRequest`, terms), `staff-role-draft.ts`, `staff-role-screen.ts`, `component-registry.ts`, `app-server.ts`: one box, unticked. The preview names what it opens: "Items, Locations: the same list in every company", and for contacts "including the customers and credit limits of your other companies".
- If the role names shared reads and the box is off: "Item read has no effect in a one-company role until you tick this."
- Decisions page: the terms of the role say "Sees records shared by every company" before the passkey.
- `ai-draft-kinds.ts` `saveStaffRole` guidance and `render.ts`: the drafter can propose the tick; the review shows it as a permission change.

### Rules all slices keep
Company-owned rows need a named company. Writes to shared records stay refused for one-company roles. Attachments, discussions and approvals on shared records keep their own SQL checks. Every decision is live, so taking the role away closes the lists at the next request. No denial becomes silent: a withheld name always says so.

### Expected-red controls
| Remove | Must go red |
|---|---|
| S1: the company passed for a company-owned link | a one-company reader sees the job's name on its slip list |
| S1: "not shown to you" (print the ID instead) | the list shows no ID for a withheld link |
| S1: the refusal to sort by a withheld name | sorting by a hidden contact is refused |
| S2: the company list as the source of offered companies | a person of company A is never offered company B |
| S3: the marker condition | a role without the tick is refused all three shared lists |
| S3: "same role and company" | the marker in one role does not open another role's reads |
| S3: `legal_entity` left out of the helper | a person of company A cannot open company B's own record |
| S3: the read-kind list | the tick never lets an operation on a shared record through |
| S3: marker under `grantCeiling` | a workflow approved before the tick gains nothing |
| S3: the author rule | an author with one-company rights cannot put the tick on a role |
| S3: the marker in the holder count | removing the tick tells the reviewer how many people lose it |
| S4: the contacts sentence in the preview | the preview names other companies' customers |

### The clicked journey
Extend `test/postgres/owner-clicks-repair.test.ts`, with a second company that has its own contact, order and stock.
1. After slices 1 and 2, role unchanged: the technician signs in, home opens in their company, they open Jobs from the menu and **find the job in the list** (the owner no longer hands over the address). The customer column says "not shown to you"; the job shows its lines.
2. After slices 3 and 4: the owner revises the role, ticks the box, reads the preview, approves. The technician still sees no names until the owner assigns the new version. Then the slip shows the part and the warehouse by name.
3. The technician opens Items (allowed), Contacts (refused: not named in the role), and company B's order by address (refused).
4. The owner removes the tick; at go-live the names are gone at the technician's next click.

### What can be built at the same time
| Slice | Files it owns | With |
|---|---|---|
| 1 | `semantic-query-gateway.ts`, `list-declaration.ts`, `surface-runtime.ts`, `surface-composition.ts` | 2, 3 |
| 2 | `workspace-entry.ts`, `surface-launcher.ts`, ADR-0037 | 1, 3 |
| 3 | `current-policy.ts`, canonical model, `patch.ts`, `apply/staff-role.ts`, `customization-service.ts`, migration | 1, 2 |
| 4 | role form files, `ai-draft-kinds.ts`, `render.ts` | after 3 |

Expect joins with unmerged work: BATCH-251L, UNIT-STOCK-2 and RENTAL-FORMS-1 edit slice 1's web files and `patch.ts`; GO-LIVE-WAIT-1 edits `staff-role-draft.ts` and `staff-role-screen.ts`. None of the nine edits `current-policy.ts` or `workspace-entry.ts`. The journey test belongs to one lane at a time: slice 2 first, then slice 4.
Slice 3 touches permission SQL and a migration, so it needs the Critical read.

## 5. Not settled by reading
- Whether the technician's Jobs list is refused by the customer name, by another link, or by both. Slice 1 covers each; the first run will show which.
- Whether other forms ask for shared lists on a path that does not carry one of the read kinds listed in slice 3. The full PostgreSQL suite with the tick on will show it.
- The cost of asking `previewEligibility` per label query. It should come from the page's one read of the person's grants, but it was not timed.
- Whether the Decisions page can show the new sentence from the terms it gets today, or needs a label added in `staff_membership_target`.
- Whether an owner can add the second company by clicking. If not, that step is a counted setup debt in the journey, as installation is.
- An archived company: its memberships stay live, so the tick would still open shared lists for someone who works only there. Today's rules have the same gap for that company's own records.
