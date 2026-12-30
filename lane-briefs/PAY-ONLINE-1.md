YOUR ID: PAY-ONLINE-1  (a customer pays a paper online; money and an open door: critical)

A company adds this by making a connection of the kind "takes payments" and placing "Pay online" on a paper or page of its choice; it sees then who paid what, the fee and the payout; without it no paper speaks of paying online.

BLOCKS-ROUND.md holds for you whole (its base does not); in BOOKS-PLAN.md "Rules for every piece" and the lines on PAY-ONLINE-1; what is there and missing: docs/execution/packets/BOOKS-CHECK-0.md on packet/BOOKS-CHECK-0, section PAY-ONLINE-1. Branch from origin/packet/BANK-MATCH-1 1f70cd21c3. CURRENCY-1 is built beside you on the same functions of open papers: change open_item_* only where the design says so and name it. Provisional migration 0442.

The card connection of 0117 made general: any service, any paper that can be owed, all of it or a part, the paper's own currency. No service, card or kind of paper has a name in program or page.
- First bring card_apply_capture to the one place where a payment is put on its paper (open_item_apply); today it writes this in its own SQL.
- The fee stands apart and a payout covers several payments: both are BANK-MATCH-1's parts, build nothing twice. 500.00 paid, 485.20 arrives: the invoice is paid, 14.80 is the fee.
- The same message twice, out of order, late, forged, for a paper that was paid, voided or changed meanwhile, too much, a payment that comes back: each has one answer, and what does not fit waits for a person by name. A message from outside is checked by its signature before anything of it is read, and says nothing about a paper to who asks.
- The program moves no money: it opens the service's own page and hears what happened. No card or bank number ever reaches us.
- A stand-in service in the tests plays all of it. The real service gets one small adapter with a written contract. Nothing in this branch can reach the internet: live calls stay refused as today, and everything is closed.
Done when: the example above; a part of 200.00 and the rest later; one payout of three payments with one fee matched to one bank line; a payment that comes back opens the paper again; the same with a made-up type of paper.

First a design of at most 80 lines with a paragraph "what a stranger with the link, and a forged message, could do", commit line DESIGN READY PAY-ONLINE-1; one read answers by a note. End with CODE FINAL PAY-ONLINE-1. New logins, functions and rights on top of the record, none taken as given. Open no pull request, open no account anywhere.
