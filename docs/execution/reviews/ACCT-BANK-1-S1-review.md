VERDICT: FIX (6 numbered fixes below; no cross-company or cross-tenant leak found, nothing reachable by people)

FOR THE OWNER (plain words)
The storage is sound: each company's statements are sealed off from every other company, lines cannot be changed after import, a journal line can sit in only one live match, and nothing here writes to the books.
Four things must be fixed before it merges: the "infected or unscanned file is never imported" promise has no test at all; a bank file (OFX) that was cut off mid-download imports the part that arrived and silently drops the rest; a US-dollar file can be loaded into a Canadian-dollar account if the caller says so; and two sign cases are guessed instead of refused.
One thing needs your ruling: a statement imported with the wrong column choices (wrong sign, day and month swapped) can never be removed, and the same file is refused forever after.
No screen exists yet and nothing is half-offered to people: the engine is only reachable from tests.

Read of origin/packet/ACCT-BANK-1-S1 @ 53518cd5e (5 commits) on base aae9fe1a0. Read-only: nothing edited, no pnpm, no checkout, no tests run. Every statement about a control or a test is from reading the code, not from a run. The one thing executed is the OFX transaction regex of fix 2, pasted into a standalone node one-liner over a literal string.
Also read on packet/ACCOUNTING-STATUS-1: the design read (amendments 15a-e, 16, 17 apply here) and the ACCT-TAX-RETURN-1 stop ruling, which concerns amendments 5 and 18 and does not touch this slice, as the record says.

------------------------------------------------------------------
FIXES
------------------------------------------------------------------
1. Scan gate is claimed and not shown (record claim 3; question 3).
   The test scanner always answers clean (bank-statements.test.ts:235-243). No test and no control covers:
   a. a scanner verdict clean=false -> bank.scanRefused, and no bytes row and no statement stored (bank-statements.ts:213-214);
   b. a reserved file with no bytes row -> bank.fileNotScanned (0138:245-249);
   c. the runtime login cannot execute ledger_bank_store_scanned (0138:487);
   d. a file reserved by one principal cannot be imported by another (0138:247-248).
   The code for all four is present and looks right; the foreign key at 0138:83-84 backs b up. Add the four subtests and at least one expected-red control (removing `!verdict.clean ||` must fail a). This is the one silent-harm claim of the packet with no red.

2. A cut-off OFX file is partly imported (bank-statement-file.ts:343-351). Confirmed by running the regex.
   A transaction block is taken only when it ends in </STMTTRN>, or is followed by another <STMTTRN> or by </BANKTRANLIST>. A file truncated inside its last transaction has three <STMTTRN> openers and yields two blocks; the third is dropped without a word, the closing balance is simply absent, and the two that arrived are stored as an immutable statement. Nothing compares the number of openers with the number of blocks or requires </BANKTRANLIST> or </OFX>. Combined with fix 5, the complete file can then be imported only as a second statement whose first lines are flagged repeats.
   Fix: refuse (bank.invalidOfx) when the opener count differs from the block count or the closing </BANKTRANLIST> and </OFX> are missing; add the unit case.
   (CSV: a record cut mid-row is refused by column count. A CSV cut exactly at a row end, or inside its last amount, cannot be told from a whole file; that is the format, not this code.)

3. Currency check compares the file to what the caller says, not to the bank account (bank-statements.ts:193-194).
   `input.currency` is never sent to the database and never compared to ledger_bank_accounts.currency_code; the definer stamps every line with the account's currency (0138:250-251, :288). A caller passing currency 'USD' with a USD OFX file stores USD amounts as CAD in a CAD account. An OFX file with no CURDEF skips the check entirely (parsed.currency is null). The existing test passes 'CAD' by hand, so it does not show this.
   Fix: pass the file's declared currency to ledger_bank_reserve or ledger_bank_import and compare it to the bound account there; refuse an OFX file with no CURDEF. Add a red.

4. Two sign cases are guessed, not refused (bank-statement-file.ts).
   a. Split columns, :281-288: a negative number in the deposit column becomes a positive deposit, and a negative in the withdrawal column stays a withdrawal. A reversed deposit written "-50.00" under Deposits is imported as +50.00, wrong by 100.00, with no notice. Refuse any negative in a split column.
   b. parseMinorUnits, :89-95: "(-5.00)" negates twice and returns +5.00. Refuse parentheses combined with a minus.
   Add both to the unit cases.

5. A wrong import is permanent and blocks its own correction (owner ruling or build).
   Statements and lines are append-only (0138:170-173), there is no withdraw path, and the digest is unique per company forever (0138:80, :221-223). A CSV imported with the wrong mapping (invertSign, or DD/MM read as MM/DD when every day is 12 or less) stays in the unmatched list for good, and re-importing the same file with the right mapping is refused as a duplicate. The only way out is to edit the file so its digest changes.
   Either add "withdraw a statement with a reason" (digest unique among statements not withdrawn; live matches ended first), or file it as owed and get a ruling before the Task. It must not reach a screen as it is.
   Same root, cheap to fix now: suggestBankCsvMapping (:174-176) offers MM/DD/YYYY whenever the five sample dates fit both orders. Suggest no date format when more than one fits, so the person must choose.

6. Record corrections (docs/execution/packets/ACCT-BANK-1-S1.md).
   a. Claim 3 says "more decimals than the currency" refuses. The code uses two decimals for every currency: parseBankCsv and parseBankOfx are called without an exponent (bank-statements.ts:181-183). True today only because the stored currencies are CAD, EUR and USD (0071:28-29); ledger_currencies allows 0 to 4. Say so and file "read minor_unit from the bank account's currency" before any other currency is added.
   b. The ruling was "build with amendments 1-18". The record departs from three of them on the lane's own decision line; all three need the orchestrator's explicit yes written into the record:
      - 15a, staging: it asked for reuse of the 0107 import jobs and the 0136 files staging. The packet reuses the CSV reader and copies the 0107 pattern (reserve by digest, scanner login attaches bytes) into two new tables; the 0136 staging is not used.
      - 15a, OFX: it calls OFX over-built for the first slice. OFX was built anyway, and fix 2 sits in exactly that code.
      - 15e: the finalized reconciliation record was moved to s2.
   c. Add fix 5 and the notes under questions 1, 3 and 7 to "Filed".

------------------------------------------------------------------
ANSWERS TO THE SEVEN QUESTIONS
------------------------------------------------------------------
(1) Tables and definers: PASS.
- Seven tables, all keyed tenant, environment, company; RLS enabled and forced, no policy, all rights revoked from PUBLIC, no grant to any role (0138:164-169). The test checks all seven (test :283-303). Listed in tenant-completeness.manifest.json.
- Accounts, files, bytes, statements, lines: statement-level append-only triggers for UPDATE, DELETE, TRUNCATE (0138:170-173). Matches and match lines: only the end columns, once, no delete, no truncate (0138:157-163, :174-178).
- Nine SECURITY DEFINER functions: ledger_bank_account_put, _reserve, _store_scanned, _import, _statements_read, _lines_read, _candidates, _match_confirm, _match_end. Each has `SET search_path = pg_catalog, pg_temp` and every object is schema-qualified. EXECUTE revoked from PUBLIC on all twelve routines; eight granted to north_star_runtime, _store_scanned to north_star_document_scanner only (0138:464-487). The three helpers are not definers and have no grant.
- Every definer takes tenant and environment from the trusted context and filters every table by (tenant, environment, company). I found no path that reads or writes another tenant's or company's statements or journal lines. Journal lines are read only in _candidates (0138:397) and _match_confirm (0138:434), both with company_id = company.
- _store_scanned takes tenant and company from its caller, as 0107:78-81 does; the foreign key to the reservation (file id + digest) and the bytes check (0138:52-54) bind it.
- Note: statement lines and statements are readable with journal_read alone (0138:332, :357); no bank permission is needed to read. Decide with the Task whether that is wanted.
- Note: match lines reference ledger_lines without company (0138:149); the company is enforced only inside _match_confirm. Correct today because no other writer exists.

(2) Parsing: by code only, exact; a truncated OFX file is partly imported (fix 2); two sign fixes (fix 4).
- No AI anywhere. Amounts by string arithmetic to bigint (bank-statement-file.ts:82-113): comma thousands only in strict groups of three, "1,23.00", "12,34", "1.234,56", exponent form, a third decimal, unicode minus and "CR"/"DR" suffixes all refuse. 18-digit cap fits bigint.
- Dates must exist in the chosen format (:130-148); the database re-checks (0138:265).
- Encoding: CSV must be UTF-8 (BOM stripped); a Windows-1252 file is refused visibly (bank.invalidUtf8), as are a lone CR, an unfinished quote, a short or long record, a blank line, a preamble before the header and a totals row. Safe, but expect refusals on real bank exports; a usability item for the Task.
- Whole file or nothing: the file is parsed completely before any database call (bank-statements.ts:177-192) and all lines are stored by one function in one transaction (0138:286-297). A zero or empty amount refuses the file with its record number. For CSV I found no partial import path. For OFX there is one: fix 2.
- OFX otherwise: one statement only, transactions by regex, FITID as reference, ledger balance kept. Notes: a comma decimal (allowed by the OFX standard) refuses, which is safe; DTPOSTED is cut to its first eight digits with no time-zone shift.
- The database does not re-derive lines from the stored bytes (record decision, last line). Exactness therefore lives in the gateway; anyone who can call ledger_bank_import with the grant can store any lines against a scanned file. Acceptable while the gateway is the only caller; say it in the Task's record.

(3) Staging and virus scan: code is right, proof is missing (fix 1), reuse is partial (fix 6b).
- Order: parse, reserve digest, scan exact bytes, scanner login stores bytes, import (bank-statements.ts:195-244). Import requires a bytes row for that file and digest (0138:245-249) and the statement has a foreign key to it (0138:83-84). The runtime login cannot write bytes. An infected file stops at :213-214 with only an empty reservation left.
- Not the 0136 document staging; a parallel table pair on the 0107 pattern. The gate is the same strength as the existing record import, not weaker: there too the serving process holds the scanner pool, checks `verdict.clean` and the digest itself, and then calls the scanner-only definer (record-import-jobs.ts:402-405). The separation is by database login, not by process, in both.
- Notes for the Task: no upload rate limit (0107:25-36 has one), and each scanned reservation keeps up to 1 MB forever, also when it is never imported; the gateway accepts a scanner in 'demo' mode.

(4) Duplicates: PASS, with fix 5.
- Same file twice: refused at reserve (0138:221-223) and by the unique key (0138:80), also when reserved twice and raced. Tested and controlled.
- Two equal payments on one day: both kept, never rejected. Identity is statement plus position (0138:106); lines of the same statement are never compared with each other (0138:294). Tested.
- Same money in a different file (overlapping export, or CSV then OFX): stored again, flagged as a repeat when day, amount and reference agree (0138:284-297), and the overlapping statement is listed. This is amendment 15b as ruled. CSV against OFX is usually not flagged line by line (the references differ); only the overlap list shows it. No money effect in s1, since nothing posts and a journal line takes one live match. s2 must not total repeated lines blindly.
- Two overlapping imports at the same moment may not flag each other (read committed, no lock on the bank account). Low.

(5) Matching: PASS.
- One live match per statement line and one live match per journal line, both by partial unique indexes (0138:136-137, :152-153), so it holds under concurrency; the loser gets bank.alreadyMatched. One statement line to several journal lines is allowed by design (15c) with exact sum, same company, account, currency and side (0138:430-437).
- Confirm needs journal_read and bank_match with the company live; end needs bank_match and a reason (0138:415-416, :455-456). Suggestions only read (bank-statements.ts:315-368); nothing confirms on its own.
- No statement in the migration or provider writes ledger_entries or ledger_lines. The test counts entries (test :851-857).
- Note: the database cannot tell a person from the assistant; "only a person confirms" holds today because no operation exists. humanRequired must come with the Task (amendment 17, already filed).

(6) Controls: the nine are real discriminators.
Each `original` string occurs once in the migration, each replacement leaves valid SQL and keeps the parameters referenced (`AND company IS NOT NULL`, `company IS NULL AND ...`), and each named test fails for the stated reason:
- bank-company-lines, -candidates, -confirm: the two companies share account ids (test :157-187), so dropping the company predicate lists, offers or accepts the other company's row.
- bank-grant: the journal reader's import then succeeds (first assertion of the subtest).
- bank-duplicate-file: the second reservation's statement stores. bank-repeated-line: no flag is set.
- bank-one-live-journal-line, bank-one-live-statement-line: the second confirm succeeds. bank-exact-sum: 100.00 alone is accepted for 300.00.
Gaps: no control for the scan gate (fix 1), a truncated OFX file (fix 2), the currency check (fix 3), immutability, or "the reserving principal imports its own file". bank-grant kills on the import assertion only; the confirm, suggest and end calls share the same helper, so that is acceptable.

(7) Claimed and not shown; half-built reach.
- Not shown: the scan gate (fix 1); "a malformed file refuses" for OFX (fix 2); "more decimals than the currency" (fix 6a); the record's gate figures (9/9 MUTATION_RED, 17/17, full CI not dispatched) were not re-run by me.
- Schema snapshot: the diff shows 5,799 deleted lines for an additive migration. I compared base and head entry by entry: nothing present in base is missing in head, and every added entry is a bank object (7 relations, 72 columns, 47 constraints, 17 indexes, 9 triggers, 12 routines). The deletions are reordering only. The snapshot confirms the grants: the bank tables carry privileges for the owner only; the routines for the owner, eight for north_star_runtime and one for north_star_document_scanner.
- Reach: the packet changes no file under apps/ and no composition, route, operation, surface or catalog file (changed paths: migration, three provider files, record-import-csv.ts, tests, manifests, snapshot, package.json). PostgresBankStatementGateway is constructed only in the test, and that absence of any caller is what carries the conclusion. The record adds that bank_import and bank_match are in no catalog (tests hand-seed them); I did not check whether a grant row for an uncatalogued permission could be created by another path. ledger_bank_account_put uses the existing books_configure grant but has no caller. Nothing reachable by people is half-built. The screen Task (record line 73) is owed and correctly filed.
- record-import-csv.ts: the new optional ceiling argument leaves the default at 200 records; existing callers are unchanged.
- Migration number 0138 is provisional (record line 7); renumber at integration.

## Orchestrator ruling (2026-12-11)

FIX: apply 1-4 and 6. Fix 5 (owner ruling, taken as recommended): a person with the bank permission may WITHDRAW an imported statement that has no confirmed match (unmatch first). Lines stay immutable and the statement and its lines stay stored, marked withdrawn, with who and when; withdrawn statements and their lines drop out of matching, the unmatched list and the duplicate checks, so the corrected file can be imported again. A statement with any confirmed match cannot be withdrawn. Test + control for each. Confirm read after the fix round, then a train.
