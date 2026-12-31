by DESK, 2026-12-31T06:29Z

You are a BUILDER. Goal: slice 6 of trees of records, rights that pass down a tree: the company's choice, off by default. Critical: rights. Start from b790f19c46224e62eb79d0457e11b4e8d06cd6b7 on packet/RECORD-TREE-1; push to packet/RECORD-TREE-6. The contract is docs/execution/packets/RECORD-TREE-1.md there: read all of it; the part "Rights", points 4 to 8, is yours, with the two reads behind it: reviews/RECORD-TREE-1-design.md and -design-2.md on claude/review-RECORD-TREE-1-design (their musts 1 are about this slice). Claim first. Built closed: what is new in declareRoleReads is a closed part, in the program and in the database, alone and inside a set. RULE ZERO: any type a tree names, proven on made-up types (test/helpers/record-tree-types.ts, record-tree-world.ts).
What I know already (read at c110f6b0bc, check it):
- "Own records only": canonical-model/src/role-reads-schema.ts and role-reads.ts (OwnRecordsPlan, compiledRoleReads, ownRecordsProblem with its closed lists), runtime/src/role-reads.ts (ownRecordsFor keeps one rule for each relationId: two roles with one link and different trees must stay apart; fieldsHiddenFromRoles, rolesShowPrice, readsOthersRecords compare by the link alone as well). ONE builder of the condition in the program: ownRecordsPredicate in postgres-provider/src/module-runtime-interpreter.ts, with isOwnRecord and ownRecordsCondition beside it.
- A SECOND statement in the database: record_kept_from_roles, paper_kept_from_roles, only_own_records (0379), and text copies in 0393 (..._on_page). All change together; one test asks all of them the same questions.
- A rule is its link, its tree AND that role's own links on the types above it. "No link, this tree" (an engine without a link to a person) is new; it must never be read as "reads them all".
- The walk stands once: record-tree-walk.ts (aboveSql, belowSql, treeTypes). Two companies can hold a record under the same ID: every step names the company. A record of a company may stand in one all companies share, never the other way. A walk ends at 20 levels. Use it; if it must be widened, tell me by a note.
- A move can change who sees a branch: the words before the yes are in link-change-action.ts (opensFor).
- It gives acts too (edit, archive what is below): the choice says so in plain words to whoever approves.
- Speed: 100,000 records, a list of one person's own must stay fast (READ-SCOPE-1 has the figures and why there is no IS TRUE); measure.
- Traps: as in the record, and: a migration's line may not begin with BEGIN or END; a test world that cannot be set up must close its server.
Done: the tests, a control for each silent harm (first of all: one person with two roles of the same link, one passing down: the hidden field and the records below, asked of every statement), a record docs/execution/packets/RECORD-TREE-6.md of at most 80 lines, recruit READ-RECORD-TREE-6, cure its musts, and say it on the board.

branch: packet/RECORD-TREE-6
