# RECORD-TREE-4: where it was, slice 4 of trees of records

Status: BUILT, CODE FINAL (read twice: REVISE at 7c8493430b and at f164910214, one must each; both cured, see below)
CI tier: pull request
Branch `packet/RECORD-TREE-4` from `packet/RECORD-TREE-1` b790f19c46 (slice 1; the cure of slice 1 and slice 2 are not in it). Contract: `RECORD-TREE-1.md`. Critical: one migration, rights, company separation.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Two sources of one record in the shared catalogue, placed as a part of a page by the company. Yes: on every type its own trees name. No type, page or trade is named in the code, and no page shows it by itself. Proven on a made-up shore.

## For the owner: everything new in the database
- **One index**, `trust_business_change_documents_named_idx`: finds a stored change by the records it names, before and after. It holds IDs only.
- **One function**, `records_once_linked`: "which records of these types were ever linked to this one by these links?" It answers types and IDs, of the own tenant and environment alone. One login may call it, `north_star_runtime`, which may read those documents already. It exists because row security lets a login use such an index only through a function.
- No table, column, login, right, role, tick or clock. Nothing is written when it is read.

## What people get
- **"What was in it"**: each stay of a record in this one, from when to when; what is there now stands first.
- **"Where it was"**: each place this record stood in.
- The past is there from the first day a link was used, also from before the company made the tree. What no document tells reads "Not recorded", never a guess.
- What is there now is told first, however long ago it came. 25 on a page, "Show older ones" up to 200.

## What the index costs (measured first, as asked)
PostgreSQL 16, 200,000 documents (one in four a new record with three links and nine values), without waiting for the disk; five rounds of 1,000 writes, twice:

| | without | with |
| --- | --- | --- |
| writing one document | 0.32 to 0.33 ms | 0.35 to 0.36 ms |
| size | table 313 MB, its other indexes 131 MB | 2.3 MB more |

- The figures are those of the final text (IDs in capitals count too).
- With a function of our own to pick out the IDs the same write cost 0.11 ms more instead of 0.02, so the index uses the database's own functions. This departs from the contract's "one function that picks the IDs out".
- Asking about an ordinary place: 2 ms. About a place that 8,000 documents name: 0.19 s.

## Rights
1. Each other record is read as the person who asks, now, through its own type's read; the right to names alone is not enough. One that read does not answer is left out of "What was in it", and reads "A record you may not open" in "Where it was", without its name, ID, link or kind.
2. "There may be others you may not open" is always said there. That there are older ones counts only what this person may see.
3. A link that somebody with a tick alone is not shown tells them nothing.
4. The record says whose it is, never its page. Under a record all companies share, the records of each company in which this person may read their type are told, each judged by its own read. The page does not say which company one belongs to.
5. Two companies can hold a record under one ID: a change counts only if it names the company of the record; one that names none is then nobody's, and the stay reads "Not recorded". A later change of a link names no company today.
6. **"Own records only"** can be chosen beside a tree since slice 2 of RECORD-TREE-1, which stands in this tree of files too (BATCH-303). The read asks each record for itself, so it follows that rule; a test withholds one record so.

## Limits
- For one answer the 2,000 records that moved last through a place are found, of all companies together, for only the records say whose they are; of them the 400 first that are of this person's companies are looked at. Beyond either, everybody whose page is not full reads "There is too much here to look through all of it", without a number. So people of one company can read that sentence because of another's many moves.
- A link changed only as a consequence of an action filed on another record would read "Not recorded". None was found.
- An ID sent in capitals is the same record; one in mixed letters reads "Not recorded".
- It says nothing of who moved it: the source "Changes" does.

## What the reads found
The page of a shared record handed on no company, so what stood in a yard was never told, and the sentence said nothing was known. Now the read finds the companies itself; proven on the page over HTTP with nooks of two companies, for somebody who may read both and one. The page of an item is shared too, but open for one company: it said "not known to have stood in anything" and told of that company alone. Now the stored type decides; proven on that page with a company chosen, both sources, two companies.

## Found on the way
Customize refused to arrange any part on a page that shows a link marked "May be changed later": the arranged page's own list of fields stood in no list of what goes by a link. One line in `link-set-dependents.ts`; on the board for slices 3 and 5.

## Where
`record-tree-source.ts` (the two sources), `record-tree-stays.ts` (from changes to stays), `record-tree-stays-read.ts` (the read and its rights), `engine-answers/record-tree.ts` (the words), migration `0488_record_tree_past.sql`.
**Closed:** the sources are there only for a design with a tree, and making one waits for the owner's yes. **Live from the first day, for every company:** the one line under "Found on the way". Customize stops refusing to arrange a page that shows a link which may change later; it gives no right and changes no page by itself.

## Gates (Node 22.22.2, PostgreSQL 16)
- PostgreSQL, 0 failed: `record-tree-past` (9 parts); before the cure, and not touched by it: `customize-link-later`, `application-grants`.
- All ten controls of `RECORD-TREE-4.expected-red.json` red for the reason they name, and restored: the seven of the read at the last code, the other three (function, words, stays) before the second cure, which does not touch those files.
- Before the cure: `test:compiler` 243, `test:agent` 116, `test:contracts` 94, `test:integration` 530 (16 of `code-room` were red only because Node lay in a private folder; 17 of 17 green with another Node), the unit files of links, parts, closed kinds and conditions, 12 architecture files.
- After the first cure: `record-parts-budget` and `standing-authority` again, both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, `check-records.sh`, the picture of the database. After the second: `record-tree-past`, the types of the PostgreSQL half, eslint, prettier.
- Red here alone, for want of a real Docker: `repository-hygiene` part 10 and `dependency-boundaries` parts 18 to 20.
- NOT VERIFIED: the whole unit and PostgreSQL suites; placing the part by clicking in a browser; a live model; the write of a document on a real disk.

## For the join
- 0488 and suite 912 are provisional. The two texts of the picked-out IDs in 0488 must stay the same letter for letter, or the index is not used; a test turns red.
- `ci.yml` conflicts with packet/RECORD-TREE-1 (suite 912 on both sides): `regen-shared`.
- Early check: `record-tree-past`, `record-parts-budget`, `customize-link-later`, `application-grants`.

## Test it yourself
1. As in RECORD-TREE-1, make Cabin and Nook with their links and the tree. In Customize open the page of a nook, add a part, choose "What was in it" and "Where it was", publish.
2. Make nook A, and nook B in A. Change B's "In nook" to a new nook C.
3. A's page: B, from and until. C's page: B, "Now". B's page: C, "Now", then A.
4. Take the right to read nooks from a role that reads cabins: on a cabin it reads no nook, and "There may be others you may not open".
