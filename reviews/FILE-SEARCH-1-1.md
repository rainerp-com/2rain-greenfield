Verdict: REVISE
512ea4ac17f41af49cf894e8683702f7d8598ef9

Read: the whole difference from c110f6b0bc without 27fede530f of OTHER-NAMES-1, by git only. Nothing was run; what the record says was measured or was red is taken as written.

**In short:** the shape is right. RULE ZERO holds: files on any record, the list "Find anything", no type and no paper named, proof on made-up types. For a signed-in person the words of a file follow the same questions as the list and the opening of that file. The words go with the bytes, both when the row goes and when only its bytes do (must 4 of the design read of FILE-ROOM-1 is cured here). Two musts, both with a small cure.

## Musts
1. **Through an AI employee a person reads words out of files they may not open.** An AI employee may do what its own role AND the person who asks may do. The policy gateway holds that (`current-policy.ts`, `ai_employee_person_grants`), and every ordinary read or opening of a file passes through it (`document-attachments.ts`, `authorizeFor`). The new place asks only the database (`file-text-place.ts` to `platform.file_text_find`), and there `document_granted` (0048) looks at `north_star.principal_id` alone. In such a chat that is the AI employee (`ai-employees.ts`, `open`), not the person.
   So: Ben may see the machine and has no `permission.download`; the AI employee's role has it. Ben asks it for "E47" and gets file name, page and the words around it. The record is asked of both, the file only of the AI employee. This work also makes the search askable by the assistant, so the way is open as soon as files are read. The off switch and the company of the issuance are not asked by this function either.
   Cure: ask view and download for both, as 0285 and 0399 do for clocked time (`is_ai_employee`, then `ai_employee_may_act` and the person's own right), or ask the policy gateway in the place before the database. Work with nobody present (`standingAuthorityOf`) has the same gap: the same cure, or the place answers it nothing. Test: an AI employee with the right, a person without it, nothing told and no hint; both with it, found. This one deserves a control.
2. **The search box asks far too much for a company with many types.** (Reckoned from the code, not run; the record says itself that the page around the search was not measured.)
   a. `file_text_find` asks `document_fields` for EVERY type the person may search, in the company and in "shared", and then again for "view", whatever types the found files are on. Each asking unpacks the whole design of the live release anew. A design of 47 types is about 0.8 MB (OUTSIDE-1-WHOLE): 94 to 141 unpackings for one search with a hit, and up to twice that when the codes are looked for alone. 0393 was written because 50 links that did this took twelve seconds. The whole search has 5 seconds, and `find-read.ts` waits for the places BEFORE it asks the ordinary lists: what is lost here is lost for names and numbers too, and the person reads "could not be read".
   b. `ownOnly` asks `previewOwnRecordsOnly` once for each type, all at once and outside a snapshot. Each call asks about every type that has an "own records" rule: types times rules, each a transaction. This runs at every search in a company with such a rule, also while the reader is off and no file has words. The finding `many-parts-ask-together` warns of just this.
   Cure: a. first the hits, then the rights, only for the types and scopes those files are on. b. ask about own records only for types in the answer, and only when it was cut. Test: "Find anything" in a design of some 50 types with a hit, with the number of transactions and the time held to a budget; and with the reader off no more transactions than before this work. If your measurement shows that a. is quick at 50 types, write the figure in the record and a. falls away.

## Shoulds
1. **A fault of the server marks good files as unreadable for ever.** `file-text-read.ts` says of a worker that did not start: "Not the file's doing: whoever asked asks again later". But `file_text_take` counts the try. If `prlimit` is missing, or memory is short for half an hour, each file it takes is 'failed' after three tries and is not read again until `FILE_TEXT_READER` rises. A stop of the server in the middle counts too. Cure: hand the file back without counting where the reader itself says it was not the file; count only a reader that died or never came back.
2. **What is left out in silence.** Where a person sees only their own records of a type, only the 1,000 newest hits are looked through and nothing says so. A run of more than 60 letters without a space is kept under no word: Chinese, Japanese and Thai text is not found by what stands in it. Both belong in "Not done, listed"; the first can be said to the person without a hint, for every such search alike.
3. **The stop.** In `main.ts` the application is closed only after `fileText.close()`; if that throws, it is not closed at all. Close both, whatever the first one does.
4. **The list for the owner** lacks the index `document_versions_content` and the internal check `file_reader_only`. Point 7 should say that it is not behind the switch: from the landing on, an assistant that is on can ask the search over everything, also without any file read. Point 3 ("only to who may see AND open it") is true for a chat with an AI employee only after must 1.

## Asked of the reader
- **The two deletes in `architecture-boundaries.ts`: right.** Each is one stored content by its whole key, only derived words, only in this migration and the snapshot, and the test refuses the same tables without the key. Let the allowed text of both end with the `;`, so that no "OR" can stand behind it.
- **The migration against the record:** one login, five functions with a grant or a trigger's work as listed, two tables without any policy (so no login reads them), two triggers. The login can run its three functions and nothing else here; each asks `session_user` once more.
- **Companies apart:** tenant, environment and scope are in the key, in the search and in the joins; the company is asked by right. Nothing found.
- **Two at one moment, a stop in the middle:** a ticket for ten minutes, `SKIP LOCKED`, words written whole or not at all; a file erased while it is read takes its ticket with it. Nothing found.
- **"More":** not said of a type of which the person sees only their own. Right.
- **Controls:** each of the four breaks the line it names, and its message is the one of that test. That "companies apart" and "may see" have none is well explained.

## At the join
- 0447 is also FILE-ROOM-1's; both put a trigger on `document_blobs` with the same WHEN, which do not disturb each other. The part of must 1 that is in the database goes into the numbered file that is joined.
- `ci.yml` and `package.json` only move or add suites; make them anew at the join.

## For the owner, in plain sentences
- Once the reader is switched on, whoever may open a file on a record finds that record by the words in the file.
- The reader is off. Switching it on where people really sign in is your yes.
- The assistant may use the search over everything as the person who talks to it. That starts with the landing.
- Scans and photos are not read until you allow a program for it.
