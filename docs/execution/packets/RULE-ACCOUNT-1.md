# RULE-ACCOUNT-1: a company's own booking rule finds its account

Status: STOP (the owner's order, 1 January 2027; the cure is written and read, four reds of its own in lists and controls stand open)
CI tier: pull request
**For the owner.** A company could make a rule that books ("when a canal toll is paid, cost against what we owe"), and it could never book. Now it finds its account as a bill does, and never guesses between two.
- **An example.** One account for costs, 6000: a toll of 40.00 books there. A second one, 6010, comes: rule and bill both stop, book nothing and name both accounts. Somebody presses "Say which account is used", picks 6010, and the toll that waited goes there.
- **Before the yes the person reads what is booked:** *"This step books on 10 June 2026: CAD 40.00 to 6000 No 6000 (debit), CAD 40.00 to 2300 No 2300 (credit)."* Who may not see amounts reads: *"This step books on 10 June 2026 to 6000 No 6000 (debit), 2300 No 2300 (credit). You may not see the amount."*
- **What people who work today notice: nothing is booked by itself.** A rule that stood in a live design before this stays still. Its page in Customize asks "This rule has never booked. Switch it on?". It books from the day that change goes live, and never a record with an earlier date.
- **What the company owes is never split.** A second account for it cannot be named while the first still holds papers or an amount. The refusal says which, how much, and the two ways on.
- **Closed in the real sign-in until your yes:** the button "Say which account is used", and making or switching on such a rule. No new right: each needs the right it needs today.

Branch `packet/RULE-ACCOUNT-1` from b058cad449, with `packet/BATCH-307` at 955b5576ec. Critical: money.
**RULE ZERO. Which blocks make this, and can a company build the same?** The button block, the register of parts and the posting rule of Customize: a company puts the button on any page, words it, takes it off. Tested on made-up types (canal toll, bridge fee, harbour logs). No page by hand.

## How it works
- **One way for papers and rules:** the account named for the kind, the currency's own first; else the only active one that takes the currency; else refused. How a paper is booked does not change: the plan of before and the plan of now were asked the same in 387 states (in `rule-account`).
- **Still or not** stands in the rule itself (`switchedOn`): left out is a rule of before, `made` one of after, `later` one of before that somebody switched on. Nothing stored told the two apart exactly, so the mark is new; old releases and changes keep their bytes.
  - An upgrade or a copy of the design applies the stored change, which has no mark: still. A step back to a release without the mark makes it still again, and a later yes starts a new day. Changing a rule that was switched on keeps its day.
  - Drafting the rule in Customize, by a person or the assistant, writes the mark; the review says in words that it switches on. It goes live only by the approval a rule needs today.
- **The yes holds for what was read.** After the entry is written its own lines are told again and compared; another account, day or amount books nothing. In the money of the books a door with nobody at it goes on as before.
- **Naming an account** (`bookkeeping_account_name` on the act `ledger_map_put`, under the right of "Put account"): refused where a currency of the company would find none that takes it, and where it would split a debt. The act refuses by itself, behind the lock every paper takes.

## New in the database: migration 0512 (the join makes it 0515; the runner refuses a gap)
- **The application may call one, and it only reads:** `platform.ledger_account_name_read`, for whoever may set up the books of that company; anybody else gets nothing. When a name is refused it also tells how much another account still holds and how many of its papers are open.
- **Called by the database alone:** `ledger_account_for`, `posting_rule_account`, `posting_rule_awake`, `ledger_account_open`, `ledger_account_name_problem`, `ledger_company_currencies`, and `posting_rule_switched`, a trigger when a release goes live.
- **One table, `posting_rule_switches`:** since when a rule books. No login reads or writes it. No new right, no new login.
- **Changed where it stands:** `open_item_post_account_plan`, `posting_rule_step` and `ledger_apply_map_put`, each by one place replaced in the text found there (it stops if the text is another). `posting_rule_worth_read` (0451) is stated again, whole.
- **0498 to 0511 changed none of these four** (searched by name). `posting-rule-step.ts`: the first-day words of BOOKS-WORDS-1 and this change both stand.

## What ran (Node 22.24.0, PostgreSQL 16 without Docker)
- **Second read: ACCEPT at f5607e79a5, no musts** (`reviews/RULE-ACCOUNT-1-2.md`, cbd293dad2). Only tests, helpers, controls and this record changed since.
- **At f5607e79a5:** `pnpm typecheck` and the PostgreSQL files that name what is touched, here and 20 on GitHub (run 53099073705), green. `pnpm build` passed one commit before; only a test changed in between.
- **All 13 controls red for what they declare, and restored:** the nine here, three that point into 0512, `b301-row-worth-unsaid`. Three needed their text put right first.
- **Our application asks for operation reader 24 now** (the act of the account map). 96 files that measure a reader are green with that act left out of their base (`without-capability-moves.ts`).
- **OPEN, red by this packet, not cured:**
  1. `merge-points-at`: `posting_rule_switches` has no answer to what a merge does with it.
  2. `books-readers`: a new function that reads the books has no answer in READERS.
  3. `expected-red-live-target`: `currency-rule-worth-asks-the-step` has to point into 0512, and be run red there.
  4. `test-reachability`: postgres-650 and postgres-660 are at 550 s of 480: move `rule-account-takes` and `rule-account-still` to lighter shards.
- **Red in this sandbox:** `ci-checkout` (2) and `repository-hygiene` (1), the same at the base; `dependency-boundaries` (3), which want `docker ps`.
- **Not run:** `pnpm build` and `pnpm typecheck` on the last commit; `preflight`, `record-claim-fidelity`, `test-lock-observability`; at least one of the last 86 unit files; the result of the 13 files asked for in `desk/ask-tests-RULE-ACCOUNT-2` is not read.

## Filed
- **Switching an account off splits a debt today; pressed on b8caa12979, not cured here.** First day; 6000, 1000, 2000; bill 40.00; add 2010 (payable); switch 2000 off; pay 40.00. Booked 1000 C, 2010 D: 2000 keeps 40.00 owed, 2010 stands 40.00 the other way. With 2010 only added the payment is refused (`ledger.ambiguousRole`) and nothing splits.
- A name cannot be taken away again, only given to another account (the act of 0093 has no such way).
- Read, not pressed: a post of the same content again, after a second account came, says "two accounts" and not "already booked". Nothing is written either way.
- The assistant cannot plan "Say which account is used": a person says where money is booked.
- To open the button in the real sign-in: move its part from `PARTS_AFTER_OWN_REVIEW` to `REVIEWED_PARTS`.

- **Before the button is opened (second read):** when both accounts hold something the review is silent; and a payment taken back after the change, then paid again, leaves the debt on the old account. Lasting cure for these and the first point: a payment goes to the account its paper stands on.

## Test it yourself
On a test company: first day, accounts 6000 (costs) and 2300 (other debts), a record type with an amount, a date and a currency, and a posting rule on it. Press its step: read the sentence, say yes, see the entry. Add 6010 (costs) and press the step on a second record: refused, both named. Put the button "Say which account is used" on a page, pick 6010, press the step again.
