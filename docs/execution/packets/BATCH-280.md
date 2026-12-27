# BATCH-280 — five accepted pieces joined on top of batch 279

Status: BUILDING (all pieces joined; the quick checks are running)
CI tier: pending full
Branch `packet/BATCH-280` from `packet/BATCH-279` `4127badcd`, its later heads merged up to `c04f8ed6e` (it holds 277, 278 and STAGE-BILLS-1). Integrator lane: no new feature. Critical: permissions, books, access from outside.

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
9. **`standing-authority`** had three questions that nobody asked with a robot: two of SOLE-GIVER-1 are asked now, `booking_moments_for_records` of 279 stands beside `time_seconds_for_records`.
10. `storageTarget` came through 278; nothing was lost.

How no text was lost: every function that a piece states was compared with its last text at the piece's base and on the tip, and merged from the three where they differ. That was so only for the three functions above.

## The general rule: does a compile check become stricter for something that could be live?
JOURNAL-READY-1 and SOLE-GIVER-1 change no compile check. ROLE-PDF-1 refuses less than before (a paper may stand beside a role that does not see a field). ONE-SHOP-ROLE-1 refuses only a wrong `personLink`, READ-LINK-90-1 only wrong `readableDays`; both are new, so no older design has them.

## Numbers
Migrations 0363 to 0367; operation readers 268 and 269, page reader 260. The schema picture is made on a `C.utf8` cluster from 367 migrations, the overload with `released uuid` first. Shards: @@SHARDS@@

@@CONTROLS@@

@@GATES@@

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
