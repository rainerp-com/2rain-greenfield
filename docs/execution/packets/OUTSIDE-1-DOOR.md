# OUTSIDE-1-DOOR — the door: an owner opens a company's outside pages with a passkey, any owner closes them

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0408_outside_door.sql`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
- Rights of roles: none are added, none are wider.
- Tables: no login may read or write any of the three new tables.
- The passkey kind `openOutside`: an owner opens the pages of one company for one group of people, everyone or its customers.
- The installer's word `outsideDoor` is off, and without it nothing is offered, written down or opened.
- The staff login may run `outside_door_prepare`: an owner writes down exactly what is to be signed, and this opens nothing.
- The staff login may run `outside_door_close`: any owner closes at once, without a passkey.
- The staff login may run `outside_door_shown`: people of the company read whether its pages are open, who opened them, and what is left out and why.
- The identity login may run `outside_door_offered`: it tells only yes or no and does not ask which company is asking.
- The identity login may run `outside_door_holders`: whose account holds which pages open, for the page that ends accounts.
- The worker's verifier login may run `outside_note_due` and `outside_note_write`: it writes down what a design that went live shows.
- `outside_suspend_lapsed`, run by the database alone (triggers on memberships, roles, grants and accounts), closes the door when its opener loses something it needs.
- `outside_suspend_archived`, run by the database alone (a trigger on the change documents), closes the door when its company is archived.
- What the yes does not cover: what people and the company's own code write, the order of parts, and the company's name at the head of the page. The terms say so too.
- Still closed: no login for outside, no function that gives a record, no process that serves a page.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? The page and the view it signs are the blocks
"Outside page" and "Show outside"; signing is the general "read it and say yes" step. The engine names no record type, page or trade.

## What an owner sees and does
1. In the preview of an outside page: "Closed. Nobody outside was ever shown these pages." and "Open for everyone".
2. They press it, and read on Decisions: each page with its address, words and buttons; each view with its records, condition, stages,
   fields and choices; every amount once more; and what the yes does not cover.
3. They confirm with the passkey, and the worker opens it. The preview then says who opened it and when, and what is left out and why.
4. Any owner presses "Close now". A new design shows less at once and never more; more waits for a new yes.

## Where the design was left, and why
- The migration takes the next free number, not the one of the design: the runner and the list of migrations refuse a gap.
- Digests come from the worker's note, for only the application knows how the parts of a design hang together.
- Pictures, lines and linked records are not signed until their piece. A kind of part nobody named stays in, or makes no note at all.
- The number of records waits for piece 3, which has a reader. Without a restore number nothing opens.
- A view waits if no open page shows it. A button waits with its page; one to the other people's pages goes out while their door shows it.
- What a button and a heading say, and what the design fills a field with, belong to the digest.
- **An archived company** can exist (its ordinary "Archive"), so its doors are suspended in that commit, and a company that comes back
  opens nothing. It is also asked at each use, from the place the plan names. The real press is in `companies-together-rights`.
- `outside_out` is the one answer to "what goes out now"; piece 3 must read that and never a plan.
- That an owner is of the company they open is asked, but no test can take it apart: an owner's seat holds for all companies.

## The first read (4eb96068fb, REVISE at 599c733dac)
Cured in 76c3d2e551, each with a control `outside-door-*` or a case; the second read confirms all but "what fills a field", which is row 1 below.

## The second read (76c3d2e551, REVISE): every point, and its proof
| Point | Cure | Proof |
|---|---|---|
| 1 what the design itself writes | `writesOf` in `outside-costs.ts`, one walk for the digest and the costs: `addLine.values`, a bill's words, `setField`, fixed words of a page button, `mark`; steps through `mergedSteps`, so a company rule's too | 16 forms in "a field is another when…"; a cost on a line and in its total; `-steps-fill-a-field` |
| small 1 order of the doors | `outside_suspend_archived` goes by `door_id` | two sessions, `-archived-in-order` |
| small 2 the hold at the yes | was there | two sessions, `-company-held-at-the-yes` |
| small 3 order of buttons | the rows of `fillsOf` are sorted | two copies in the other order |
| small 4 the wide control | only `1 !== 16` now, for there are 16 forms | `-what-fills-a-field` |
| the two sentences | above; the first also in the terms | the exact text of the terms |

**For `packet/COST-FOLLOW-1`, seen while reading and not built here:** `addLine.relations`, `parentRelationId` and `numberFieldId`; `shortfall.toFieldId`,
`unit.toFieldId`, `stampFieldIds` and each `backLinkRelationId` of a button; `describeFieldId` and `draftNameFieldId` of a bill; `links` of an
opened record. This packet moves onto its list at the join. The price of a line is in `OUTSIDE-1-WINDOW.md`, piece 4.

## Tests and controls
- **The last cure, on `07a762cf34`:** PostgreSQL `outside-door` 33, `outside-door-clicks` 1, `outside-former-costs` 4, `outside-preview` 30,
  `companies-together-rights` 10. Unit `outside-door` 7, `outside-view-customize` 41, `outside-page` 13, `customization-upgrade` 149,
  `line-fill-append` 10. The four controls it adds or changes: red and restored; no other quotes a changed line. Both parts of the types, eslint,
  prettier, `regen-shared --check`, `check-expected-red.sh`, the check of the schema. Architecture `expected-red-live-target`, `merged-steps`,
  `repository-hygiene`: 34 green, one red that needs a real Docker (below).
- **Before, green, and not run again** (`56a1b330be` to `ed2b0fc1a2`; since then the migration changed in one loop and one text): `staff-workflow-decision` 25, `staff-open-kinds` 1,
  `prepared-bills` 5, `sole-giver-clicks` 1, `daily-step-run` 4, `daily-step` 24, `standing-authority-run` 6, `standing-authority` 15,
  `repeating-journals-run` 14, `repeating-journals` 15, `staff-owner-seat-boundaries` 2, `staff-decision-registry` 11, `migrations` 10,
  `application-grants` 4, `trust-substrate` 3.
- **The 47 controls `outside-door-*`:** each red for its own reason alone and green when restored, on commits from `078721cfba` to `ed2b0fc1a2`; the lines they quote stand as they were.
- **Older controls, red and restored:** `due-company-boundary`; the six `ext-agreed-price-*` that quote `agreed-prices.ts`.
- **Architecture, all 54 files:** green but for six tests that need a real Docker or a user who is not root, for the orchestrator:
  `dependency-boundaries` (the three "matrix pre-lock guard" and "matrix refuses to start" tests), `repository-hygiene` ("matrix lock and
  legacy-process waits"), `test-lock-observability` (two: the matrix, and the wrapper, "cannot record its lease").

## Not checked
- The full combination run and the pairs of blocks: GitHub's. Eight older controls of other packets that quote `agreed-prices.ts`
  (`JOB-GAPS-276`, `READ-SCOPE-1`, `LOOKUP-KEEP-1`): here only a list of names moved, and their lines still stand.
- The cost of the new trigger on the change documents under load: one look into an index for each write.
- The join with batch 286: the number, the snapshot, the grants list; a program's account must count there as no person.
