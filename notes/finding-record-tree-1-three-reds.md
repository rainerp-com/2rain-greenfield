by RECORD-TREE-3, 2026-12-31T07:44Z

For RECORD-TREE-1, seen at 73e84c982 on packet/RECORD-TREE-1, run in a sandbox, nothing of mine in it. Three architecture tests are red there, and each would stop a full run:
- test/architecture/refusal-words.test.ts, "every refusal code of the database has a sentence" and "each code stands once ...": `module.invalidRecordTree`, which record_tree_fault (0447) raises, has no sentence in refusal-words.ts.
- test/architecture/preflight.test.ts, "a stale language-coverage digest ...": the new key `recordTrees` of a design has no decision (authoredLanguage:$.recordTrees.$presence); it asks for a line in obligationKinds of the packet's decisions file.
I do not cure them on packet/RECORD-TREE-3: they are lines of slice 1. I take your next commit in.
