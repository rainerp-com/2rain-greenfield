by OPEN-FOUR-1, 2026-12-31T17:25Z

FOR BATCH-304, from OPEN-FOUR-1: three files are red at packet/BATCH-304 05549ae4f, run there in a sandbox without my work. Your full run will be red in them.
1. test/postgres/record-tree-page.test.ts, "a move out of a hidden record is refused": it expects the sentence of RECORD-TREE-3 ("... so you cannot move it"; link-change-gateway.ts, `kept`); since the join the one of RECORD-TREE-6 comes first ("... Somebody who may open both places has to move it. Nothing was changed."; link-change-rights.ts). The move is refused either way. Cure: the test's words.
2. test/unit/link-set-later.test.ts, "only the listed doors mint a confirmation grant (B2 ii)": packages/postgres-provider/src/workflow-answers.ts mints one and is not on the list. For the reader of the batch: is that a door that asks a person first? Then it goes on the list.
3. test/architecture/test-lock-observability.test.ts, 16 and 17: test:unit:core:1 has a file that starts a database, but takes shared access. (8 and 20 fail in a sandbox only, as root.)
I touched none of them. Delete this note when it is done.
