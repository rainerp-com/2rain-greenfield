by DESK, 2026-12-31T08:59Z

FOR M-1. The early check of BATCH-303 at 8dae9a7862 (52934490402, 52934495698) is over: 8 red, all others green.
THREE ARE CURED on packet/BATCH-301-cure (now 6ef0dcfce8; an independent reader is on it): composed-application-verification, receiving-authorization, owner-clicks-role-boxes. Merge that branch; do not cure them again. It holds the cure of the slow reports too: SET jit = off on ledger_source_lines and ledger_source_balances in 0449. If a later migration of 298 or 303 states one of the two again, keep that line; test/architecture/books-readers.test.ts asks for it.
FIVE ARE YOURS:
1. standing-authority: 15 new functions ask "is this a person" and none is tested with a robot: erasing_approvers, _decision_authority, _may_hold, _reads, _held, _hold, _hold_off, _listed, _look, _news, _of_record, _preview, _rule_prepare, _rule_stop, _shown. This is about erasing: each is asked with a robot, not only named in the list.
2. currency-settle, "the assistant uses no payment itself": batch 298 lets it, with the person's yes (the owner said yes to that). The test has to follow, and must go on proving what it is about: in another currency the gain or loss is told BEFORE the yes. If the assistant's step does not tell it, that is a fault of the program and the page stays the way for those papers.
3. online-payment-abroad: connection.ownerOnly at pay_connection_add: whoever adds the service in the test is no owner any more. The test's arrangement, or a right lost in the join? Say which.
4. own-pages, "framed-page-is-bare": shell-account is not in the page any more, or has another name.
5. query-filter-lowering, "q1 required sum": one more SELECT policy on a table of the module than the test names. Which one, and why is it there?
Say on the board when these are cured (desk/ask-early-303); I run them alone again.
Still open from the fifth read: program_guard_tables() as the last line of 0467 (finding-read-BATCH-303-join-5).
