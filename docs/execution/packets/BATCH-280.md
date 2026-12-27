# BATCH-280 — five accepted pieces joined on top of batch 279

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BATCH-280` from `packet/BATCH-279` `4127badcd`, its later heads merged up to `d256d24e4`, BUILT (it holds STAGE-BILLS-1 and main `213eb83f9` with 277 and 278). Integrator lane: no new feature. Critical: permissions, books, access from outside.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| JOURNAL-READY-1 | `fc5b62996`, accepted at `5241522d5` | 0363 | A journal that repeats can be prepared as a draft on its day, once somebody ticks that. A person still marks it ready and posts it. |
| ROLE-PDF-1 | `4e4942a3c`, accepted at `4305736a3` | 0364, operation 268 | A role may be allowed to make and open the papers of records it reads whole. A paper that prints something the role may not see is refused in words. |
| ONE-SHOP-ROLE-1 | `cd2cf04f3`, accepted there | 0365, operation 269 | A shop names its manager, and a role can let that person read the result of their own shop and nothing else of the books. Wages stand in the costs as one sum for each entry. |
| READ-LINK-90-1 | `e8e2831da`, accepted at `67d4a2943` | 0366, page 260 | A customer's link can stay readable for 1 to 90 days; the time to answer stays 14 days at most. A change published in Customize ends it earlier, and a list names those to send again. |
| SOLE-GIVER-1 | `00406de55`, accepted at `b1ca8303d` | 0367 | The only person who can give rights may give themself the role to correct clocked time, and nothing else. The history says so. |

**To tell the owner:** no page lets an owner sign for the daily run yet, for journals as for bills. Until there is one, nothing is prepared by itself.

## The notes, answered
1. **`staff_part_waits`**, one last text (0366): 279's with `rules` of STAGE-BILLS-1, then `rolePapers`, `ownResult` and `readableDays`. The worker's list holds the same. `batch-280-role-ticks` asks both for each tick alone and for both, one yes open and the other closed, and for the rows of 279.
2. **`staff_choice_grants`**, one last text (0365) with both ticks. `staff_member_closed_part` is stated by none of these pieces: 279's stands.
3. **One list of ticks:** `papersOpen` is gone, `ticksOffered` holds both filters (`staff-role-draft.ts`, `roleTicks`). A role that loses the tick for its own shop reads the tick's words and not a code.
4. **`contact_version_allowed`** (0366) holds the linked names of 0349, `contact_paper_ended` of 278 and the frozen paper. `batch-280-read-and-change`: a line removed still reads; another customer: dead at the next press, also with its page open; put back: stays dead; "Links to send again" does not offer that paper.
   The note also asked for "dead after an answer". That cannot be reached: a quote its customer answered keeps that customer, also when the answer is taken back (`stage`, then `signed`). The test holds that instead.
5. **`contact_links_ended`, `contact_outstanding_grants`:** no caller of 278 uses the old shape; types and a search for the SQL names say so.
6. **`document_publish_stage`** is ROLE-PDF-1's text on 0136. FILE-OFF-1 (281) must start from 0364. The old body of `document_module_generated_allowed` is in `document_module_paper_allowed`.
7. **SOLE-GIVER-1:** each new tick is a grant beyond "Correct time", so nobody gives themself such a role (`batch-280-role-ticks`); shared names are a grant as well. The refusal now says the way out: "If they cannot give it, because they do not hold it themself, give this role to someone else, who then corrects the time."
8. **STAGE-BILLS-1:** that only a person presses the stage is asked again on this tree (`stage-bills-people`).
9. **`standing-authority`** had three questions that nobody asked with a robot: two of SOLE-GIVER-1 are asked now, and 279 asks its own.
10. `storageTarget` came through 278; nothing was lost.

How no text was lost: every function that a piece states was compared with its last text at the piece's base and on the tip, and merged from the three where they differ. That was so only for the three functions above.

## The general rule: does a compile check become stricter for something that could be live?
JOURNAL-READY-1 and SOLE-GIVER-1 change no compile check. ROLE-PDF-1 refuses less than before (a paper may stand beside a role that does not see a field). ONE-SHOP-ROLE-1 refuses only a wrong `personLink`, READ-LINK-90-1 only wrong `readableDays`; both are new, so no older design has them.

## Numbers
Migrations 0363 to 0367; operation readers 268 and 269, page reader 260. The schema picture is made on a `C.utf8` cluster from 367 migrations, the overload with `released uuid` first. Shards 776 to 782 are new here, 787 in all, in four jobs of at most 197; four files of STAGE-BILLS-1 moved to shards with room. 596 and 602 stand at 470 s and 410 s; the longest of ours, 779, at 520 s.

## Controls to run on GitHub: 120, by name in `BATCH-280-older-controls.md`
52 new (JOURNAL-READY-1 11, ROLE-PDF-1 15, ONE-SHOP-ROLE-1 12, READ-LINK-90-1 8, SOLE-GIVER-1 6), 53 older ones that name another file, 15 with another text or test. The join adds none.
- **Red here for their reason and restored:** `own-result-billed-by-still-asks`, `link-later-asks-by-its-own-uses`, `old-paper-opened`, `own-result-its-own-yes`, `role-papers-wait-in-sql`, `role-choices-wait-in-sql`, all at `a6a50fef4` (before STAGE-BILLS-1 came), and `read-link-closed-in-sql`, `link-days-closed-in-sql` at `5fe78b1ab`. The other 112 were not run on the joined tree: only their texts are checked.
- **Longer than ten minutes here,** beside other runs: `old-paper-opened`, `read-link-closed-in-sql`, `link-days-closed-in-sql`; so expect it of all that use `read-link*`, `customer-link-days` and `link-later-papers`.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16, its own Chromium; passed/failed)
- **The last tree:** types, the real production build, eslint and prettier on every touched file, boundaries, app and demo release, `regen-shared --check`, 8,254 control texts, schema picture without drift, `git diff --check origin/main...HEAD`: clean.
- **Product code as on the last tree** (after them only test helpers, lists and records changed): unit in seven parts 7,238/0, walkthroughs 513/0, compile-perf 5/0, compiler 241/0, integration 483/0 (`semantic-gateways` in it), agent 110/0, `test:contracts` 93/0, page budget 1/0.
- **Architecture 458/8.** Two were a fault of this join and are green now: a unit test of ROLE-PDF-1 reached the helper that starts databases, so its design stands in a file of its own. **Six this sandbox cannot run** (real Docker, or a user who is not root); the orchestrator runs them: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- **PostgreSQL and browser files on the last product code, 21 files, 0 failed:** `read-link` 12, `read-link-clicks` 4, `own-result-doors` 4, `own-result-goods` 3, `role-papers-email` 1, `sole-giver-clicks` 1, `prepared-bills` 5, `batch-278-paper-later` 2, `batch-280-read-and-change` 6, `batch-280-role-ticks` 3, `link-later` 12, `own-result` 14, `own-result-manager` 4, `role-papers` 9, `role-papers-later` 1, `role-choices-role` 1, `sole-giver` 9, `repeating-journals-run` 14, `stage-bills-people` 8, `standing-authority` 15, `migrations` 10 (`C.utf8`).
- **At `707d60b3c`, before 279's last product fixes (links that may change later, a press sent again), 0 failed:** `prepared-bills-changes` 6, `-quantity` 8, `-release` 6, `-safety` 10, `customer-link-days` 10, `contract-signatures` 28, `contract-sign-browser` 1, `role-choices` 12, `role-choices-files` 9, `role-reads` 12, `result-report-speed` 3, `repeating-journals` 14, `batch-279-total-holds-lines` 1.
- **Earlier, on this join before STAGE-BILLS-1, 0 failed:** `customer-link-uploads`, `-views`, `link-later-papers`, `link-set-open-links`, `linked-paper-signed`, `paper-names-issued`, `batch-279-when-later`, `staff-company-memberships`, `standing-authority-run`, `schedule-store`, `payment-run`, `ready-to-check`, `batch-272-monthly`, `daily-step-faults`. With STAGE-BILLS-1: `daily-step` 24, `staff-finished-goods-closed`, `application-grants`, `engine-grants-explicit`.
- **Not verified:** full CI; the fresh-tenant picture (these migrations add nothing to the module schema); the other PostgreSQL and browser files; the 112 controls above.

## What 281 must take from here
- `staff_part_waits` and `contact_version_allowed` start from 0366, `staff_choice_grants` from 0365, `document_publish_stage` and the paper questions from 0364 (FILE-OFF-1 too). The next free numbers: migration 0368, operation reader 270, page reader 261, shard 788.
- `ticksOffered` is the one list of ticks: a new tick with a yes of its own goes into `ownYes` (`staff-role-draft.ts`).
- One file moved from unit part 1 to 5, so that none passes 1,900 s; parts 1 and 5 have no room left.

## DEBT TO REPLACE (RULE ZERO, owner, 27 December; accepted before it)
- **"My result"** (ONE-SHOP-ROLE-1): a page made by hand, no company can make or change it in Customize (`apps/web/src/my-result.ts`).
- "Links to send again" was on main already; its rows moved to a page of their own, also by hand (READ-LINK-90-1).

## Filed
- From the join review (ACCEPT at `1b6feca14`, `db5fce6b9`): "Links to send again" still lists the row of the customer before, without his paper; the two new ticks are no parts of their own in the list of pairs; no index on `contact_decisions(grant_id)`.
- 279's cure `5d2d6a781` came in after that review. Of the files of the five pieces it touches only `document-posting-engines.ts`, in two comments.

## Test it yourself
1. Customize, "Staff role": tick "May make and open papers of records it reads whole" and, where shops name a manager, "May read the result of its own shop, department or place only". Open only one of the two names as the installer: only that box is there.
2. Send a quote with 14 days to answer and 90 to read, then change its customer on the quote's page: the first link opens nothing any more.
3. Alone in a company, press "Give myself a role to correct time" on Decisions; then give somebody else Admin and try again: refused, with the way out.
