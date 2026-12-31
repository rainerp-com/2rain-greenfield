# BATCH-290 — lines, totals, copies, papers and lists

Status: BUILT (green in the lane; the join is read and its points are done; the owner has said yes to FIRST-STOCK-1; the full run is GitHub's)
CI tier: pull request
Branch `packet/BATCH-290` from `ddb98f5aa`, with main `b4d5630f7b` (batches 287, 288, BUILT-IN-OUT-1 and CI-GATE-1) merged forward, and batch 289 at its last head `de8ad33ed92a10d19d04e2ab05ca4fccb40d2d6b` (joined at `5345c15e1d`, then its three commits of tests and record), which lands first. Integrator lane: no new feature. Critical: money, stock, one right. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens blocks and engines that exist (its own record says how); the join adds no page, block, button or right, and no shipped code knows a type.

## For the owner: what each piece means
| Piece, taken at | Migration | In plain words |
|---|---|---|
| LINES-AT-ONCE-1 `50067b7a0` | none | The assistant writes a record with up to 500 lines after one yes, whole or not at all. |
| COPY-RECORD-1 `4789962d65` | none | One button makes a new record from an old one with its lines, at today's prices or at the old ones, as you choose. |
| SETS-1 `959ae6d992` | none | A line can sell a set: its parts are taken from stock, the customer sees and pays for the set. |
| TOTALS-RULE-1 `b5c48e006b` | none | Nobody takes more from a record than it has, also when two people press at the same moment. |
| TOTALS-LINE-1 `93acb9a57b` | none | Totals stand as columns beside each line, and a total opens the records it counted. |
| TOTALS-ROOM-1 `58f299aeaa` | none | Larger totals fit; one that is too large is said and not cut. |
| TOTALS-FREE-1 `25c1ab09b9` | none | A record may have any number of linked records; its total no longer stops the 1,001st. |
| PAPERS-GAPS-1 `e26bbe785f` | none | A printed paper leaves out empty lines, sorts its lines as you choose and prints a choice by its words. |
| EXCEL-OUT-1 `82ca02848` | none | A list or a report leaves as an Excel file with real numbers and dates. |
| PROVE-1 `0acb1b16d` | none | Tests only. |
| COUNT-ORDER-2 `8e63ba1aa1` | none | When goods moved after they were counted, the count says which lines and takes them out with one press. |
| PARTNER-CODES-1 `80ca2b6ce8` | none | A thing is found and printed by the number that your customer or supplier uses for it. |
| FORMULAS-1 `dd47225639` | 0415, its lock | You type a formula as in Excel, for a value or for a rule that must be true before a record is saved. |
| BUTTON-FORMS-1 `274ca0cd1a` | none | Every button's form looks like a record's form, and a link can open it filled in; nothing happens before the person confirms. |
| NEW-BESIDE-1 `336bf17437` | none | "+ New" beside a link in a form adds the missing record without leaving the form. |
| FIRST-STOCK-1 `ef985929f0`, with FINISH-COST-1 `725747fea4` | 0413, 0414 | A new company gives its opening stock a cost on its first day; finished goods go on after a rollback. |

**New functions and rights.** No role, login, table grant or EXECUTE grant is new. Ten inner functions of 0413 and 0414 are new, none runs with its owner's rights and nobody may call them from outside; `stock_cost_source_gone` is gone. 0415 opens nothing: it closes.
**Approved by the owner, 29 December 2026 (evening): FIRST-STOCK-1,** the only new right of the batch; it stays in. In the owner's words: "Batch 289 lands closed; batch 290 lands with opening stock costs." The whole text:
> Once opening stock is switched on, whoever may set up stock accounting can put a company's stock in its books before any record type brings goods in at a cost; that choice and its two accounts are for good. Until such a type is live, only the owner (the owner's seat of that company, or every right to read there) types and reads what goods cost in counts, opening stock and corrections, and in moves between own companies once the design has a stock action; nobody, the owner included, is shown an average cost or a stock value. Once one is live, only who may read all such types sees costs. After a rollback of a type by which goods came in, in any of the own companies, also if that receipt was taken back, only who could also read that type sees them, until it is active again; a role made later cannot get that read, and cannot finish goods into stock. A type by which nothing ever came in takes nothing away when it is rolled back: averages show and goods are finished as before the trial, also for a role made later. Only while no such type is left at all, the owner who types and reads costs must be one who could read the type taken out, even if nothing came in by it.

**To know, no new right (TOTALS-LINE-1):** who sees only their own records gets "See your own": the same total over the records they can open already, and the page says it is theirs alone.
**Closed until a review of their own:** every new kind of change (copy, limit, partner's codes, "+ New", sets) is refused in the real sign-in, and so is what is new in a formula. Three new things come with kinds that may be open already: empty lines and order on a paper, a rule asked at an action, totals as columns.

## The join, by meaning
- **A copy beside sets.** COPY-RECORD-1 copied the parts of a set and SETS-1 wrote them again: a copied order wanted everything twice. The parts stay behind now, and the page says that they are written anew from today's list. Found by the one company below.
- **A paper that comes after a count** (BILL-FIRST-1 beside COUNT-ORDER-1): goods that a count found before their supplier's paper was booked would stand twice. The page of that paper now names the count and the goods. It is said, not refused: the count may have found others.
- **Sets beside "take from stock":** a line whose own goods left before its parts existed says so and offers no more of either.
- **Totals.** TOTALS-RULE-1's lock and TOTALS-FREE-1's free number of links are one text; "at most N, that number stays" is said for a record's own lines alone. A total sums only the record's own rows (SETS-1), also in the fast lists of batch 288. A record with lines and a list of steps are asked once, whole, at their end.
- **A rule that can never pass** is named on its card: a field that must be empty and that the action itself fills in.
- **A busy record is not a refused starting value:** the save says "somebody else", and nothing is saved without its price. Tested now. **One lookup by name.** A scan or a search asks all types, a file and a written line ask one; both take the type's own lookup from one place (`ownLookup`). They stay two questions, since only the second may refuse two of one name. A partner's code goes through both.
- **Equipment.** The words of COUNT-ORDER-2 know batch 288's "became your own equipment"; adjustments have one key (`adjustmentKey`), COUNT-ORDER-2's copy of it is gone. **Excel:** asked again, a file stays of the kind first asked for; a company that is none gives no file and no error page; a report's column Company holds the name. One file was opened in LibreOffice: numbers, days, a leading 0 and `=1+1` as text are right.
- **Printed lines by a partner's code** (PAPERS-GAPS-1 with PARTNER-CODES-1): one test, `partner-codes-issued`. **The assistant's first call** passed its limit of 16,384 bytes with four new kinds. Seven kinds say their purpose in a shorter sentence; none lost a word of its rules.
- **A cure of BUILT-IN-OUT-1:** with the built-in orders gone no form offers a currency, so the assistant refused every one. It takes the currencies that the platform knows now, and only one that the person named (`session.ts` as in `e9552dd16f`; `agent-currency`, on a made-up type).
- **What is new in a formula was not closed in the real sign-in,** though its record said so: its two kinds of change may be opened to a signed-in owner, and everything new came along. 0415 closes exactly that (texts, days, yes or no, a rule with a formula) until its own review; a formula that could be made before stays as it was. Asked in the database in `formula-functions`. **`days` reads as in Excel now** (FORMULAS-1): `days([End], [Start])`, the end first. A formula that stands keeps its meaning and is shown in the new order; nothing we ship was typed in the old one.
- **What a set writes** (its parts, how many for one) stands on the one list of written fields, so a figure kept from somebody is followed there too.
- **NIGHT-CONTROLS-1, joined at `48dcb341a1`:** the five night controls that were red on main are repaired and one is new (what another bill already took of an arrival is left out). Tests and evidence only, no program change; read by the orchestrator.
- **Batch 289, the pages for people outside.** Its migrations keep 0408 to 0412, ours are 0413 to 0415; no function is stated in both. Our readers of pages are 301 to 303: under 300 a program of batch 289 would have taken a design it cannot read. One `frame-src` in the page's policy holds the maps and our own frames (two were sent before, and a browser takes the first alone). A place on a paper is called by one text (`link-label.ts`), with the partner in it.
- **A formula rule asked before one action** was drafted by the assistant as a rule at every save. It is refused in words now, like the other rules that no action can ask (`formula-rule`).
- **FIRST-STOCK-1** (to take it out is more than its merge commit: later commits stand on it in 0413, the schema picture and `stock-setup-review.ts`; its part of `batch-290-one-company` and of `standing-authority`, the shipped release and the pins of `rows-pages-replay` go too, and 0415 becomes 0413): its first count's notice stands before COUNT-ORDER-2's in one answer; its notice before the yes stands before MADE-COST-1's offer. It says "takes or receives pieces without a cost". No function of 0405 to 0407 is stated again in 0413 or 0414. **Who counts as the owner of what goods cost** (`stock_cost_owner`, 0413): a release that names no read at all made everybody one, because "every read" was then empty. It makes nobody one now. No real release was like that. Asked with a robot in `standing-authority`.

### What two pieces state in full, compared with each piece's own
| Text | Pieces | The last one |
|---|---|---|
| `lockTotalledParents` | TOTALS-RULE, TOTALS-FREE | RULE's order, with FREE's "no bound for links" |
| `figureSumSql`, `figureTotalSql` | SETS, batch 288 | both with SETS' own rows |
| the end of a record with lines | LINES, COPY, TOTALS-RULE | the totals of its head, then the whole act, inside COPY's one hearing of the rules |
| the finder of a linked record | LINES, PARTNER-CODES | LINES', then the partner's code where nothing has the name |
| `previewTaskStep` of Post | COUNT-ORDER-2, FIRST-STOCK | both, first stock first |
| the review of the stock accounts | batch 288, FIRST-STOCK | both notices |

### What rested on a built-in record
`record-copy-prices`, `record-with-lines-people`, `prove-1-partner-score`, `prove-1-frame-order`, `totals-rule-press`, `totals-rule-ways` and `count-order-books` stand on a company's own types; what they claim is unchanged. Nothing new stands on the frozen design.

## By hand, all in ONE company of its own types (`batch-290-one-company`)
Opening stock with a cost before the first receipt, goods bought, a set sold, the order copied (its cart has its parts once), a price that the total stops, both carts out at 30.00 each, and a count with one line taken out because its goods moved. 265.00 is left in stock, the books balance and the stock check is quiet. `batch-290-one-form`: one form with all parts at once, and its list as an Excel file.

## Measured (sandbox, 4 cores, other runs beside it)
- **Compiling is not slower.** The three long design files passed their 90 s limit under load, so each was run on main and here at the same moment: 95.9 and 97.1 s, 92.8 and 91.7 s, 227.2 and 226.9 s for every step compiled cold; all green. **Clocked time over 100,000 records that have clocks:** 2.2 s. **A total of totals over 100,000:** 3.5 s. Under load they took up to 7.1 and 9.3 s; the sign-in service ends a statement after 10 s. 500 lines written at once: 4.9 to 6.4 s to look, 5.0 to 6.0 s to press.

## Checked in the lane (no GitHub run was started)
- Both type projects by their exit code, eslint and prettier on every changed file, boundaries, shipped and demo release, lineage, `new-document-names`, regen and shards, controls, both schema pictures (415 migrations), `git diff --check`.
- All 87 PostgreSQL files that the pieces add or change, and their neighbours in counts, costs, finishing, own equipment, moves between companies, imports, papers and the closed parts. All 784 unit, compiler, integration and architecture files. Files that ran out of time beside others passed when run again. After batch 289: 43 database files (its outside pages, the places both batches share, the two of this batch) and 85 architecture and unit files, types, lint and controls again.
- Left to GitHub: `repository-hygiene` and `dependency-boundaries` (three cases) want a real Docker, `test-lock-observability` a user who is not root, `inventory-backup-restore` a `pg_restore` in a container. Not run here: the PostgreSQL files that share only a helper with the pieces. Eleven controls run red and restored: four of the join (`b290-…`), the three older ones of TOTALS-RULE-1, two that follow the joined text, two of FIRST-STOCK-1.
- Found by a run and not by a type: an import lost in the join kept every list that offers a file import from opening. The lane's type check had counted lines and not the exit code; it goes by that now.

## Limits
- Found, on main too: a field that is to be compared byte by byte (`collation: binary`) follows the sort order of the database. Where that is a language's, "Alpha" comes after "a" (`query-filter-lowering`, red here and green with byte order). Not changed here.
- COPY-RECORD-1, LINES-AT-ONCE-1: while 500 lines are reviewed or saved (up to about 9 s), new records of the same number series and changes of roles wait. A row of a file that meets such a lock is tried again before it counts as wrong.
- SETS-1: who may not read the parts sees the stock of those lines as withheld, also without a set. The first cost plan (0315) still counts a priced line by its own item, not by its parts; it is a comparison, nothing is posted from it. A copied record does not take along links between lines of the same record.
- Not measured: a count of 2,000 lines in a company with its stock in the books. A copy reads each line of a set before it asks the limit of 500.
- FORMULAS-1's change for many records at once waits for BULK-1, which is not in this batch. The platform's own list of currencies has CAD and USD. The assistant refuses EUR, though a contact can have it as its currency.
