# SALES-TAX-T1: the tax catalog made fit for a page, and its rights
YOUR ID: SALES-TAX-T1
Critical: money and permissions (one full review follows). Read SALES-TAX-1-DESIGN.md in this folder first. Section 6 holds the binding rulings and stands above the text before it. Then FIX-252.md (working rules, PostgreSQL here) and docs/execution/packets/BATCH-264.md to BATCH-268.md.
Branch packet/SALES-TAX-T1 from origin/main (28e63b0b0 or later). Model claude-opus-5-6. Only piece T1: no page (T2), no invoice (T3), nothing in the real sign-in.

WANTED
1. Places, tax codes with one or more taxes, their rates from a day, registration numbers per legal entity, as the design says. The program holds NO real rate, place name or "taxed or not": every one is data a person enters. Tests use invented ones (tax A 10 %, tax B 4 %).
2. The newest version wins; no withdrawal table. A mistyped tax number or printed name can be corrected while no live bill carries it, and is refused after, in words.
3. A second name for the same tax is refused in words.
4. One read of versions and history that T2 can show.
5. Rights, the owner's yes of 24 December and nothing wider: whoever may set up the accounts (`ledger_account_put`) may enter rates and numbers; choosing the tax accounts belongs to "Put account"; whoever may read the financial reports (`ledger_report_read`) may read the tax report later. No new role, no new permission. Clerks get no tax right. If another right seems needed: STOP and write the question in the record.
6. No new ledger role or account kind. If one seems needed: STOP and ask in the record.

TESTS, on PostgreSQL
- Code X at 10 % from 1 January: 100.00 on 31 January is 10.00. A rate entered by mistake for 1 March and entered again for the same day: the newest counts, the history shows both, and a bill already issued keeps what it was issued with.
- Two legal entities: the number and accounts of one never show for the other. Two companies: the same, on every read and write.
- A reader cannot write; a clerk without the right gets a sentence; two people at once: one wins, the other is told.
- A company that never opens tax reads the same bytes as today (test/fixtures/company-rule-pins.json does not move, or you list why).
Each refusal and each right has an expected-red control.

NUMBERS: migration 0294 and no other. New PostgreSQL files: pack-postgres-shards, then regen-shared.
END: record docs/execution/packets/SALES-TAX-T1.md (80 lines at most; line 3 Status, line 4 `CI tier: pending full`), all gates of FIX-252.md, last commit title starting "BUILT". No PR, never main, never force. Public repository: invented numbers only.
