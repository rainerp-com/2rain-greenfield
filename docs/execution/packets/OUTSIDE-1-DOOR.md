# OUTSIDE-1-DOOR — the door: an owner opens a company's outside pages with a passkey, any owner closes them

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0395_outside_door.sql`
- Rights of roles: none are added, none are wider.
- Tables: no login may read or write any of the three new tables.
- The passkey kind `openOutside`: an owner opens the pages of one company for one group of people, everyone or its customers.
- The installer's word `outsideDoor` is off, and without it nothing is offered, written down or opened.
- The staff login may run `outside_door_prepare`: an owner writes down exactly what is to be signed, and this opens nothing.
- The staff login may run `outside_door_close`: any owner closes at once, without a passkey.
- The staff login may run `outside_door_shown`: people of the company read whether its pages are open, who opened them, and what is left out and why.
- The identity login may run `outside_door_offered`: is the installer's word stored, yes or no.
- The identity login may run `outside_door_holders`: whose account holds which pages open, for the page that ends accounts.
- The worker's verifier login may run `outside_note_due` and `outside_note_write`: it writes down what a design that went live shows.
- `outside_suspend_lapsed`, run by the database alone (triggers on memberships, roles, grants and accounts), closes the door when its opener loses something it needs.
- `outside_suspend_archived`, run by the database alone (a trigger on the change documents), closes the door when its company is archived.
- Still closed: no login for outside, no function that gives a record, no process that serves a page.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? The page and the view it signs are the blocks
"Outside page" and "Show outside"; signing is the general "read it and say yes" step. The engine names no record type, page or trade.

## What an owner sees and does
1. In the preview of an outside page: "Closed. Nobody outside was ever shown these pages." and "Open for everyone".
2. They press it, and read on Decisions: each page with its address, words and buttons; each view with its records, condition, stages,
   fields and choices; every amount once more; that what people or the company's own code write is seen at once; that the order can change.
3. They confirm with the passkey, and the worker opens it. The preview then says who opened it and when, and what is left out and why.
4. Any owner presses "Close now". A new design shows less at once and never more; more waits for a new yes.

## Where the design was left, and why
- The migration is 0395, not 0404: the runner and the list of migrations refuse a gap. It is renumbered at the join.
- Digests come from the worker's note, for only the application knows how the parts of a design hang together.
- Pictures, lines and linked records are not signed until their piece. A kind of part nobody named stays in, or makes no note at all.
- The number of records waits for piece 3, which has a reader. Without a restore number nothing opens.
- A view waits if no open page shows it. A button waits with its page; one to the other people's pages goes out while their door shows it.
- What a button and a heading say, and what the design fills a field with, belong to the digest.
- **An archived company** can exist (its ordinary "Archive"), so its doors are suspended in that commit, and a company that comes back
  opens nothing. It is also asked at each use, from the place the plan names. The real press is in `companies-together-rights`.
- `outside_out` is the one answer to "what goes out now"; piece 3 must read that and never a plan.
- That an owner is of the company they open is asked, but no test can take it apart: an owner's seat holds for all companies.

## The read of the door (4eb96068fb, REVISE at 599c733dac): every point, and its proof
| Point | Cure | Proof |
|---|---|---|
| 1 words, buttons | The digest holds the words; `outside_sorted`, `outside_out` | four controls `-button-*`, `-words-*` |
| 2 what fills a field | `fillsOf` in `outside-costs.ts`, the same walk; the terms name what is not followed | `-what-fills-a-field` |
| 1 count | made by `regen-shared`; one control on a grant is pinned by hand | the live-target test |
| 2 close beside a yes | prepared rows first, then the open one | two sessions, `-close-in-order` |
| 3 hash of the items | a digest alone is changed | `-digests-of-the-yes` |
| 4 unknown kinds | named kinds go out; an unknown part throws | `-named-kinds`, unit |
| 5 missing right | throws | `-unknown-right` |
| 6 address, order | both in the terms | the terms case |
| 7 archived company | in that commit, at each use, at the yes | three controls `-archived-*` |
| 8 cases of their own | owner writes, signs, closes; another's row; not held; stage; staff read; holders | eight controls |
| 9 rights per login | one closed list over all logins, functions and tables | `-rights-per-login` |

The price of a line is written into `OUTSIDE-1-WINDOW.md`, piece 4.

## Tests and controls
- **PostgreSQL, green.** On `56a1b330be`: `staff-workflow-decision` 25, `outside-former-costs` 4, `outside-preview` 30, `staff-open-kinds` 1,
  `prepared-bills` 5, `sole-giver-clicks` 1, `daily-step-run` 4, `daily-step` 24, `standing-authority-run` 6, `repeating-journals-run` 14,
  `repeating-journals` 15, `staff-owner-seat-boundaries` 2, `staff-decision-registry` 11. On `078721cfba`: `migrations` 10,
  `application-grants` 4, `trust-substrate` 3, `standing-authority` 15 (red first: the door's five questions about a person now meet a
  robot). On `ed2b0fc1a2`: `outside-door` 31, `outside-door-clicks` 1 (real passkey and browser), `companies-together-rights` 10.
- **After 56a1b330be the program changed in two places:** a stopped door empties its plan instead of deleting it (a rule of the
  repository), and the refusals of the door have their sentences in the shared list. Only what these can touch ran again.
- **The 47 controls `outside-door-*`:** each red for its own reason alone and green when restored, on commits from `078721cfba` to `ed2b0fc1a2`, which hold the same migration.
  `-live-needs-a-yes` survived at first, for its test had no yes to misuse; the test is stronger now.
- **Older controls, red and restored:** `due-company-boundary`; the six `ext-agreed-price-*` that quote `agreed-prices.ts`.
- **Unit, on `d6d4526359`:** 14 files that read what changed, 201. On `ed2b0fc1a2`: `outside-door`, `refusal-words`, `regen-shared`.
- **Quick checks on `ed2b0fc1a2`:** types in both parts, eslint and prettier of changed files, `regen-shared --check`, `check-expected-red.sh`.
- **Architecture, all 54 files:** green but for six tests that need a real Docker or a user who is not root, for the orchestrator:
  `dependency-boundaries` (the three "matrix pre-lock guard" and "matrix refuses to start" tests), `repository-hygiene` ("matrix lock and
  legacy-process waits"), `test-lock-observability` (two: the matrix, and the wrapper, "cannot record its lease").

## Not checked
- The full combination run and the pairs of blocks: GitHub's. Eight older controls of other packets that quote `agreed-prices.ts`
  (`JOB-GAPS-276`, `READ-SCOPE-1`, `LOOKUP-KEEP-1`): here only a list of names moved, and their lines still stand.
- The cost of the new trigger on the change documents under load: one look into an index for each write.
- The join with batch 286: the number, the snapshot, the grants list; a program's account must count there as no person.
