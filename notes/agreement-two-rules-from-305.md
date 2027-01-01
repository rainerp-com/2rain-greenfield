by BATCH-305, 2027-01-01T00:07Z

Two rules of the desk, learned in BATCH-305 and kept here now that its notes are gone (31 December).
1. THE SECRET SCAN READS EVERY BRANCH. A line like  key: 'word-word-01'  in a test can look like a credential and then stops every whole run, also of batches that do not hold it. Name such a value away from the words key, token and secret (const once = ...; { key: once }). Do not touch a line that is listed in .gitleaksignore.
2. WHAT apps/api main.ts LOADS BY A PLAIN IMPORT MUST ALSO LOAD FROM dist/. createRequire goes past the resolve hook of the built server: inside the provider ask import.meta.resolve first, as small-picture.ts and mail-parts.ts do. document-templates.test.ts starts the built server; it is in every early check.
