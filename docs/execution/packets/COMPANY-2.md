When you make a second company, it can take goods in at once. Whichever way it is made, nobody has to set up anything else.
Example: you make "Harbour Kites" and take 10 kites in the same minute. Before, you were told that whoever looks after the application must set it up.
If its stock cannot be prepared, no company is made, and you read why in one plain sentence. A company you have already gets this at the next start. If one of them cannot be prepared, only that one waits; everybody else works on.
It takes over the stock rules of your first company, with one exception: it never begins with stock below zero allowed.
It keeps the same business day as your others. A clock of its own stays closed until stock asks that clock too (part 2, not built).
Nobody gains or loses a right, and no day of money or stock moves. Not built yet: the sentence that says who sees a new company at once.

# COMPANY-2, part 1: a company is set up whole

Status: CODE FINAL
CI tier: pull request
Branch `packet/COMPANY-2`, base `origin/main` 3f4df9ca5 (BATCH-298). Its migration is 0502 since BATCH-305. Invented names.
**RULE ZERO.** Which blocks make this? None is added. A company is an ordinary record with its ordinary form, and the set-up hangs on the write of the type that the storage plan marks (`legalEntityMaster`), not on a name. A company needs to build nothing for it. Proof: a design that calls its companies "Boat house", and a repair order made in Customize that takes its parts from the new company's stock.

## Which ways there are, and what each does now (RUN on PostgreSQL 16)

| Way to make a second company | Can it? | Takes 10 pieces in |
|---|---|---|
| Form, clicked in a browser | yes | yes |
| Assistant (its channel, by the gateway) | yes, after a person's yes | yes |
| A button that copies a company (`declareRecordCopy`) | yes | yes |
| An app of the company that asks a person (`askableActs`) | yes, by that person's own press; alone it is refused (409) | yes |
| Among other records in one press, under a savepoint | yes, by the writer such presses use; no act of the catalogue does it today | yes |
| Restore from the archive | yes | yes |
| File; workflow by itself | **no**, by rules that stand | - |

## The new functions (`db/migrations/0502_company_set_up.sql`), complete

| Function, all in `north_star_internal` | Login | What it may |
|---|---|---|
| `company_set_up(company)` | `north_star_module_runtime`, a login of our own server that no person has, and the two projection roles that are members of it. `north_star_runtime`, the login of our own server, may take that role on (`0008`), and that is how the writer calls it; it has no right of its own to it | adds what is lacking for a live company that this very transaction wrote; refuses every other one, an archived one and another tenant's |
| `company_stock_begin(t, e, company)` | none | adds one missing stock row; never changes one |
| `companies_set_up_missing(t, e)` | none | names the live companies without that row; writes nothing |

No table, role, login, policy or clock. In the program: `setUpCompany` (last in `insertRecord` and in a restore), `setUpCompaniesThatStand` (at every start, before every step of Customize and after every switch of a version; one company that cannot be set up is logged with its ID and the reason as `COMPANY_NOT_SET_UP`, the others go on, and the next time tries it again; a lost connection or a stop still goes out) and `leftByUnfinishedCheck`.

## What people who work today notice

- **A second company takes goods in.** Ben takes 10 kites into Harbour Kites; before, he was refused. One that is there already can do so after the next start or the next change of the design, an archived one when it is restored.
- **A refusal in words:** "The company was not made, because its stock could not be prepared. Nothing was saved."
- **The first page opens** with two companies, in the last one used, else the main one (built before, on this branch). New: a page that is drawn as the answer to a press never picks a company (`toRead: !feedback`), so its message is not lost.
- **Moving goods between own companies,** where that is open, offers the new company to a person who has that right in both.
- **A clock of its own** can begin only on a coming day once a company is made, for its stock row is there. Nobody can set one today, so nobody notices.

## Decisions, one line each

- The set-up function stands in `north_star_internal`, not in `platform` as designed: the writer's role may not use `platform` (RUN), and it gets no wider right for this.
- The design called that role one "without a sign-in". It has one, used by our own server (RUN); the design is corrected.
- `companies_set_up_missing` names and does not write: only the change documents tell what a cut check left, and the program reads those.
- A company that a check made and a person changed afterwards counts as real: it gets its row.
- **Part 1b is left, as ruling 2 allows.** It takes more than one entry. A fact of the catalogue is asked by a move of a record that is there (`record-fact.ts`, its first comment): the general form of a new record and the general "read it and say yes" step show none, and would have to learn it first, with a rule for who may read the names.
- The company type's ID is fixed by the compiler (`isPinnedLegalEntityMaster`); a business can call it otherwise, and the tests do. No code of this packet reads the ID.

## Tests and gates

RUN in the cloud machine (Node 22.24, not the pinned 22.22.2; PostgreSQL 16 through `scripts/dev/fake-docker.sh`), nothing on GitHub:
- **New, on PostgreSQL:** `company-set-up` (every way but the app; settings; the repair order; who may call; a person of company 2 alone), `company-set-up-together` (the same press twice, two people with one code, a stop in the middle, a set-up that fails, a version that goes live before and after, older companies, one of them that cannot be set up), `company-set-up-check` (a check cut by SIGKILL, then a start; the buyer of the demo), `company-set-up-app`. All green.
- **Controls:** 12 in `test/evidence/COMPANY-2.expected-red.json`, each run, red for the reason it names, and restored.
- **Neighbours:** 88 PostgreSQL files that name what is touched. 83 green at once. `migrations` and `module-storage-transition` were red for an old schema picture, `workflow-wait-day` for its order (below); all three green after the cure. `inventory-backup-restore` and `proof2-repair-stock` are red without this work too, with the same errors: not cured. Why, from the read: the first is this machine (`fake-docker.sh` answers `pg_restore` with `pg_isready`, so nothing is restored; with the real program it is green); the second is the program and its test (it presses `bookkeeping_books_start_set`, which its design places on no page, and since BOOKS-PARTS-1 such an act is retired; its cure is that the design places the button).
- **Tests that change:** `company-move-world`, `open-item-accounts` and `workflow-wait-day` gave a company a clock from the beginning *after* it was made; that is refused now, so they give it before. `batch-277-kind-company` no longer writes the stock row by hand.
- Unit, integration and web tests that name the touched files: 48 files, 904 tests, green (one needed an older commit fetched). Both type checks, eslint and prettier on the changed files, `regen-shared --check`, `check-expected-red.sh` (9,872 entries): green.
- **`test/architecture`:** green but for what this machine cannot do, to be run elsewhere: `dependency-boundaries` (the four "ephemeral PostgreSQL is removed ..." and the three "matrix ..." with a planted container), `tenant-completeness` ("ADR-0011 enumeration ...") and `repository-hygiene` ("matrix lock ...") need a real Docker; `test-lock-observability` (two "cannot record ... lease") a user that is not root; `ci-checkout` (two on older commits) the whole history, red on 49b6ac83d too.
- **The cure (COMPANY-2-CURE),** RUN on Node 22.22.2, all green: the four `company-set-up*` files, `customization-boot-and-record-upgrade`, `staff-owner-activation-recovery` and `customization-world` (they touch the start and the switch), both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` (9,873 entries); of the controls only the new one, `company-that-cannot-stops-nobody`: red for its reason and restored. The 88 neighbours were not run again.
- `scripts/check-records.sh` stops here on an older commit that this machine does not hold.
- NOT CHECKED: the time a set-up takes with many companies; the real sign-in; the long Playwright walk. BATCH-303 and 304 were not on main, so nothing was merged.

## Filed

- After a switch every company's stock row is moved, about 15 ms each in the read's run, and stock cannot be posted until it ends: `provision_inventory_scope` looks through all time zones for each row, though only the root has to move.
- Copying the *main* company is refused and makes nothing (RUN): "Default entity" must go along and there can be one only. The person reads "module uniqueness contract rejected the value", which is no plain sentence. Older than this work. And `business_calendar_put` lets a change through that brings a day back; since 0479 an owner reaches it by the button that sets the time zone, once the installer opened that; part 3 cures it.

**Test it yourself:** start the application, make a second company under Contacts, Companies, choose it at the left, and take goods in under Inventory.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "COMPANY-2",
  "base": "3f4df9ca5b6d7947b47d53861657b741b1d0d64d", "head": "34b01dd47eb68c3f27bbdfc0e74e334e2026b8bb",
  "changedPaths": [
    ".github/workflows/ci.yml", "apps/web/src/plain-refusals.ts", "apps/web/src/refusal-words.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/workspace-entry.ts", "apps/web/test/surface-runtime-contract.test.ts",
    "db/migrations/0502_company_set_up.sql", "db/schema.snapshot.json", "package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/verification-leftovers.ts",
    "packages/runtime/src/opened-record-run.ts", "scripts/run-matrix.sh", "test/architecture/company-set-up.test.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/COMPANY-2.expected-red.json",
    "test/helpers/company-move-world.ts", "test/helpers/company-set-up-world.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/batch-277-kind-company.test.ts", "test/postgres/company-set-up-app.test.ts", "test/postgres/company-set-up-check.test.ts",
    "test/postgres/company-set-up-together.test.ts", "test/postgres/company-set-up.test.ts", "test/postgres/menu-count-own-page.test.ts", "test/postgres/open-item-accounts.test.ts", "test/postgres/workflow-wait-day.test.ts", "test/unit/app-alone.test.ts",
    "test/unit/steps-that-stay.test.ts"
  ],
  "symbols": [
    {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "setUpCompany"},
    {"path": "packages/postgres-provider/src/composed-application-runtime.ts", "name": "setUpCompaniesThatStand"},
    {"path": "packages/postgres-provider/src/verification-leftovers.ts", "name": "leftByUnfinishedCheck"}
  ]
}
```
