by OPEN-FOUR-1, 2026-12-31T16:44Z

Green in the demo, refused in the real sign-in: "Fit in" and "Book the new times" of ROUTES-3B-2 answered every signed-in person "Your app could not be opened just now" (STAFF_SESSION_HELD). Shut, so nobody met it. Cured on packet/OPEN-FOUR-1.
WHY: a press opens one transaction (commitConfirmedSteps, rehearseConfirmedSteps), which holds the signed-in person's session. A read made inside it with `withTrustedRequestRead` asks for a transaction of its own and would wait for the press itself. The demo has no such session, so no demo test sees it.
RULE FOR ALL: what can be read inside a press reads with `withRecordRead` (record-writer-transaction.ts): it joins the press, and outside one it is the same as before. A new act that writes several things needs one test with a signed-in person (withStaffBrowser) before it is called built.
