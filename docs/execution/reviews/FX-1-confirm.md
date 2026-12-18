VERDICT: MERGE
(MERGE = to the integrator's re-cut after ME-3a/REVERSE-1/ME-3b, never "apply 0143 as written". No wrong amount, no wider grant, no crossed company found. Item 1 is owed before FX-2, not before this merge.)
Confirming read of origin/packet/FX-1 @ 3a5760d06 vs 2acf11725, by git diff/show and a git archive in /tmp/claude-1000/fx1-confirm-37134; nothing checked out, edited or pushed; no pnpm. Reviewer: Fable 5.2.

OWED (not blocking this merge)
1. The record tells the owner of a confirm step that does not exist. docs/execution/packets/FX-1.md:58 says each company "confirms its home currency once through Set books start". On this tip, naming the stored currency is a no-op that keeps its source (db/migrations/0141_ledger_home_currency.sql:63; ME-1a.md:36 "no person-confirms path is built"; test/postgres/ledger-books-by-hand.test.ts:1434), and 0143:309-310 converts only for source 'owner'.
   Example: an existing CAD company with entries (source 'backfill'). The owner picks CAD: nothing changes. Picks USD: refused, frozen. Its USD invoices refuse ledger.homeCurrencyProvisional for good. Same for a company started by an API call without the field ('default') once it has an entry.
   Reach: loud, never a wrong amount. A new company through the form has no stored currency (0071:257), must pick, and lands on 'owner', so only pre-existing/backfilled and field-less-API companies are stuck. Pre-tenant, and foreign posting is off until FX-2 anyway.
   Owed: correct FX-1.md:58 at the re-cut; bind on FX-2 (or an ME-1a follow-up) a real "owner confirms the stored currency" action before foreign posting turns on. Commit ac3ee80bc reordered a test seed to get round exactly this.
2. Ruling 1 "restore the two omitted constraints" is recorded, not done: 0143:103-112 still lacks `reversal` and its kind_shape branch. Right on this base (REVERSE-1 and ME-3a are not on main, which ends at 0140); the union is written in 0143:18-20, :101 and FX-1.md:9-14. The integrator must do it; the reversal-mirror test and control stay owed there (FX-1.md:14).
3. Ruling 5 said "any residue goes to the rounding line"; the lane instead refuses a line that converts to 0 (0143:327-331, `ledger.homeAmountZero`; FX-1.md:29). Safe and matches the ADR's "nonzero home amount"; a choice for the orchestrator to note. Unreachable at CAD/USD/EUR rates.

FIXED AND CHECKED
4. Ruling 1, marked patch: 18 hunks in the writer, each `-- FX-1 {..}` with `-- FX-1 was:` lines. I ran test/architecture/ledger-writer-patch.test.ts on the archive: 1/1, 0103 rebuilt byte for byte. I applied fx1-writer-patch-marked's mutation in a scratch copy: red with the declared message. The glob test/architecture/** runs it in CI; hygiene list updated (repository-hygiene.test.ts:243). Hand-merge map is in the record (FX-1.md:8-14).
5. Ruling 2, untouched form: ME-1a ebb7d898 merged (still the ME-1a tip); the compiled form has no defaultValue (0 in app.compiled.json); empty/null keeps the stored currency and source (0141:117, :133-137). FX-1's test (ledger-books-by-hand.test.ts:1334-1431) posts USD in a USD 'backfill' company after two untouched saves with a USD->CAD rate present: home USD, rate 1, no rate row. The control puts the CAD preselect back in 0141 and reds that assertion by hand-trace (the entry would convert at 1.35).
6. Ruling 3, exponents: test :937-999 calls ledger_home_amount at 2, -1, -2, -3 with test currencies XTA (0 dec) and XTB (3 dec), halves both ways, plus one writer run at exponent 2. I recomputed all nine by hand (93, 38, 34, 0, 2, 1234, 1236, 2, 4): right. Control `0 * exponent` fails the first case as declared; fx1-half-even's added kill (1150 -> 35 under half-up) is the first half case that differs. Exponent +3 (0-dec into 3-dec) is not run; same code path.
7. Ruling 5, zero and name: storage CHECK home_amount > 0 on ordinary lines (0143:132), writer refusal (0143:331), kind and key renamed `revaluation` everywhere (no `fxRevaluation` left in db/, test code or the record). Mirror path copies stored non-zero homes, so it needs no check.
8. Ruling 7, rate row: NOT NULL on a foreign entry inside ledger_entries_home_rate (0143:98) and a foreign key to platform.dated_factors (0143:100; target has the primary key, 0142:48; rows are append-only, 0142:57, so a correction never moves a referenced row). Test :1033-1062 proves both refusals and that the same rows with the real row commit. Both in db/schema.snapshot.json.
9. Rulings 6, 8, 9, 10, 11 are in the record (FX-1.md:30, :38, :58-60). No GRANT added in 0141/0143; diff outside ME-1a's merge matches the record-claim paths.

NOTES
10. fx1-home-zero-storage proves a name, not a commit: its row is 10000 at 1.35 with home 0 (test :1022-1030), which the commit trigger refuses as a mismatch even with the CHECK loosened. The CHECK is still real (it is the only stop for a true zero written past the writer). Add it to the record's "Review 10" list.
11. fx1-home-zero-refused's message says "was posted"; under the mutation storage still refuses the row, so nothing posts. Red is real; wording only.
12. The rate-row key binds tenant and environment, not company, currency pair, date or value; the writer holds those (0143:313-316). Ruling 7 asked no more.
13. Counts: 1971 manifest entries (real); FX-1 manifest 28 (real); every `original` aimed at 0143 or 0141 occurs exactly once and none sits in a comment line (59 + 11 checked); live-target gate 13/13 with CLASSIFIED 747 (run by me). The record's "31 re-pointed" is 32 by my count (FX-1.md:37, :43; 27 FX-1 + 32 others at 0143, + 1 FX-1 at 0141 = the 60 it states).
14. test/evidence/FX-1.expected-red.json:61 claim text still says `fxRevaluation`. Cosmetic.

COULD NOT VERIFY
- No PostgreSQL run: the 3 new subtests, the reds of the 6 new PostgreSQL controls, whether fx1-untouched-not-owner kills exactly its 7 and nothing undeclared, the re-run of the 32 re-pointed controls, and every PostgreSQL/unit count in the record (21, 58, 1553...). Hand-traced only.
- typecheck, lint, prettier, regen-shared, snapshot regeneration, full CI (rides a train).
- ME-1a round 2 itself (ebb7d898) rides in; no confirm of it is on this branch. Not reviewed here beyond the lines FX-1 depends on.
- The re-cut on ME-3a/REVERSE-1 bodies does not exist yet; this verdict does not cover it.

## Orchestrator ruling (2026-12-11)
MERGE, to the re-cut only. 0143 is never applied as written.

The integrator binds:
(2) Re-cut 0143 on main's writer bodies at landing, after ME-3a and REVERSE-1. Add back the two constraints and keep every earlier writer change. Writer order: ME-3a -> ACCT-DOC-CORE -> REVERSE-1 -> ME-3b -> FX-1. Five other packets also replace ledger_write_entry.
(10, 11, 13, 14) Tidy at the re-cut: make the zero-storage control red on a commit, fix the message wording, correct the re-pointed count to 32, and rename fxRevaluation in the manifest claim.

(1) BINDS FX-2: build a real "confirm home currency" action that every company can reach, including backfilled companies and companies set up through the API without the field. Until FX-2, foreign entries are refused loudly with no wrong amount. Correct FX-1.md:58 at the re-cut.

(3) Accepted: a line that would convert to zero is refused outright, not sent to the rounding line. That is safe, and it is recorded as the ruled behaviour.

Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets, and until writer order is satisfied.
