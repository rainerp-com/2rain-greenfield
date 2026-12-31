# COMPANY-2: what is still true about a second company, and the first page

Status: DESIGN. Section B (the first page) is built; the rest is designed in `COMPANY-2-design.md`, not built.
CI tier: pull request
Branch `packet/COMPANY-2` from `origin/main` 3f4df9ca5 (BATCH-298 is on main by now). No migration, right, role, grant or design change. Invented names.
**RULE ZERO:** no block is made. An existing rule (last company, else the main one, else the first) now holds for every page that is opened to be read, on made-up types as on ours.

## A. What is still true (RUN on PostgreSQL 16, the shipped application, empty company, 31 December 2026)

| Way to make a second company | Can it? | Takes 10 pieces in | Its day at 00:30 | First page | Who sees it at once |
|---|---|---|---|---|---|
| Form (clicked in a browser) | yes | **no** | the day before | error (cured in B) | everybody with all companies |
| Assistant (its channel, by the gateway) | yes, after a person's yes (`risk.ts:85`, READ) | **no** | the day before | the same | the same |
| Restore from the archive | yes | **no** | the day before | the same | the same |
| File | **no**, refused when it is set up | - | - | - | - |
| Workflow | **no**, never by itself | - | - | - | - |
| Own button | **no**, no act of the catalogue makes one | - | - | - | - |
| Outside program | **no**, 0 of its acts are about a company | - | - | - | - |

- **Goods:** the first company took 10 in; each of the others was refused with `INVENTORY_POSTING_CONFIGURATION_UNDECLARED`, also after a restart. The stock row is written for one fixed company only (`composed-application-runtime.ts:1170, 1202, 2391`) and moved for those that have one (`:2340`). No sign-in may write it (RUN, `has_function_privilege`).
- **Clock:** 03:30 UTC on 10 June is 00:30 in Halifax. A second company books it on 9 June, on the clock of all (Edmonton). With a clock of its own, put there by hand, its **money** is on 10 June and its **stock** still on 9 June. With real goods at 01:00 in Halifax: stock day stored 29 December, money day 30 December. The cause: `inventory_business_period` asks no company (`0073:177`). No sign-in may set a clock (RUN).
- **A clock later:** a company with a stock row is refused one from the beginning (`calendar.overrideBackdated`), and gets one from the start of a coming day. Four moments around the change: only the one after it is another day; the other company does not change.
- **First page:** 422, "Legal entity required", for a person who has chosen no company since the program started. Who has opened one before was sent there. Lists opened from the menu ended the same way.
- **Who sees it:** both people of the local demo, at once; both have all companies. A person with a role in the first company alone sees only that one, and may not make a company (refused by the policy).
- **Beside it:** a new installation holds 16 companies, 15 of them archived: our own check of a version leaves them.
- **File:** "its records are issued, signed, posted or counted, and a file never does that". **Workflow:** a company is in the closed set of `workflowTierBDependencies`, so `provenAlone` (`workflow-gateway.ts:878`) refuses its create. **Button:** 968 offers of a design looked through, none makes a company.

**What the earlier notes said otherwise.** WHOLE.md, A.10 has file, own button, automation and outside program make companies: they cannot. Its reason for "the clock before the stock row" falls away with BATCH-303 (design, section 1). Its question 1 speaks of Kim, "who works in all your companies": in the real sign-in a staff role always names one company, so this is about owners and helpers (READ, `0118`).

## B. The first page (built)

- `apps/web/src/workspace-entry.ts`: `entryCompanyChoice` may be given a company to fall back on; `resolveWorkspaceEntry` gives one only to a page that is **opened to be read** (`toRead`): the main company, else the first this person may open. The company used last goes first. The page is then opened by an address that names the company.
- **A press never gets it.** Saving, bringing in a file or changing many at once without a company is refused as before; else a page of company 2 that was open over a restart could save into company 1.
- A record that all companies share still opens without one and asks. The company's own first pages had this rule already; both now read "the main one" at one place (`isMainCompany`).
- One old test held the error in place ("the page asks for one", the warehouse page). It now holds the new way.
- *Limit:* the company used last is known until the program is started again. Then it is the main one.

**Tests:** `surface-runtime-contract.test.ts` (the choice), `surface-data-binding.test.ts` (main, last used, main one not theirs, none at all; what a press asks gets none), `menu-count-own-page.test.ts` on PostgreSQL (first page, and the list of a made-up type).

**Test it yourself:** start the application, make a second company under Contacts, Companies, start it again and open it as the other person. You are on Today, in the main company; at the left you can choose the other.

## C. Gates

RUN on the tree of section B, in the cloud machine (Node 22.24, PostgreSQL 16 through `scripts/dev/fake-docker.sh`), nothing on GitHub:
- `surface-runtime-contract` with `surface-data-binding` 274 of 274; `menu-count-own-page` 4 of 4; the neighbours `entry-speed` 9, `closed-words-menu` 7, `side-page-clicks` 11, `own-pages-clicks` 20 and `document-form-staging` 28, all green; architecture (seam, general blocks, first-party names) 14 of 14.
- Both type checks, eslint over everything, prettier on the changed files, `regen-shared --check`, `scripts/check-expected-red.sh` (9,861 entries): green.
- NOT CHECKED: the long click-through `composed-application.spec.ts` (Playwright) was read, not run. `check-record-ci-tier` needs older commits than this machine has. The runs of section A were made with throw-away scripts, which are not kept.

## Filed

- `business_calendar_put` lets a change through that brings a day back (Auckland to Honolulu with a day from 04:00: 9 June, then 8 June). Nobody can call it today; the design cures it in part 3.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "COMPANY-2",
  "base": "3f4df9ca5b6d7947b47d53861657b741b1d0d64d",
  "head": "4ce15b58de4c0e8cd50e9ac811f8166cc04a7572",
  "changedPaths": [
    "apps/web/src/surface-runtime.ts", "apps/web/src/workspace-entry.ts",
    "apps/web/test/surface-runtime-contract.test.ts",
    "test/integration/surface-data-binding.test.ts", "test/postgres/menu-count-own-page.test.ts"
  ],
  "symbols": [
    {"path": "apps/web/src/workspace-entry.ts", "name": "isMainCompany"},
    {"path": "apps/web/src/workspace-entry.ts", "name": "resolveWorkspaceEntry"}
  ]
}
```
