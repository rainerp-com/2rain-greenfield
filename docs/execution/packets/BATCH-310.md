# BATCH-310 — keep older bills, postings and trial records in the right company

Status: BUILT. Independent reads cover the joined work and repairs through 136c15ee88.
CI tier: pull request

## For the owner

When you receive 12 kg from an order for 20 kg, the next draft can ask for
the remaining 8 kg. It keeps the unit. Someone who cannot see all the
deliveries cannot use the button to learn how much has arrived.

A designer can propose a set of bookings, such as a driver and a truck for
one trip, and a calendar showing both. The existing choices for who may set
up trips and calendars still apply. Trying a new version happens separately.
The sample records stay out of the company's work.

An authorized person can answer questions when a new version can no longer
use a company change. Someone else approves with a passkey. An owner can
approve alone only when there is no other eligible approver. Leaving out a
change can hide saved work. Going back one step brings it back.

Before the first day of the books, someone issuing a bill sees why money
cannot be taken against it later until the older balance is brought in.
Bringing it in twice would double the debt. A change in the opening figures
or an ambiguous old approval requires a fresh review. The button stays closed
in the real sign-in. Older unpaid invoices with tax still wait.

A posting rule for a CAD 40 toll can use the one eligible cost account.
With two choices, it waits for someone to name one. An existing rule stays
off until switched on. The choices for setting up rules and naming accounts
stay closed in the real sign-in. No program can book or pay by itself.

With 50 drafts and two posted journals, a reversal shows the two postings.
If more than 50 postings qualify, open the exact journal. Showing part of
the list could lead someone to choose the wrong one.

## Pieces and independent reads

| Piece | Joined work and reviewed repairs | Migration |
| --- | --- | --- |
| ADOPT-JOIN-1 | 5fe342ca63, 215cde452b, 114783cf94, aaff77304d, 9c246e473b | 0521, 0522 |
| PUBLISH-CLEAN-1 | 933b249c25, joined at 6da2a60ae9 | 0523 |
| RULE-ACCOUNT-1 | 24e3099f63, 037398f894, aaff77304d, edf0041a51 | 0524 |
| BOOKING-SET-FORM-1 | 54d45345fb, joined at 933b5f5a51 | None |
| COPY-LEFT-1 | 19df1c5472, 94edc56dc2, joined at 4045079ec8 | None |
| ROAD-SIGNED-2 opening | 19f8ace305, joined at 11f92c469b | 0525 |
| EARLY-UNIT-1 | 12f20199b8 | None |
| CONTROL-REPAIRS-1 and approval checks | bf729d08cf, b8bce64a82, 6222f6ee9e, 69902c433c | None |
| Journal reversal choices | 136c15ee88 | None |

## Database and access

No new login, role or business permission. The two new tables are listed here.
The earlier migration numbers in separate branches can overlap.

- 0521 keeps old numbers in platform.open_item_old_numbers. Triggers refuse
  changes, deletion and truncation. The existing north_star_runtime login
  can read books_first_day and books_first_day_of. The internal checks keep
  numbers, dates, taxes and the papers used together within one company.
- 0522 lets that login read open_item_adopt_ties and open_item_adopt_plan,
  check open_item_adopt_yes, bring in one or several groups with
  open_item_adopt_group and open_item_adopt_groups, and check the count
  with open_item_adopt_count. The existing north_star_module_runtime can
  call ledger_start_stands to check when the books began.
- 0523 pairs a trial with its environment through trial_of and ties the
  verification evidence to it. Only the installer can call trial_environment.
  Four guards prevent reassigning a trial or using it as a live environment.
- 0524 records rule activation in platform.posting_rule_switches. The existing
  north_star_runtime calls posting_rule_step and posting_rule_worth_read
  with a company and can read the named account with ledger_account_name_read.
- 0525 removes the two upgrade_answers_closed triggers on customization_upgrades
  and release_approvals. The existing server and approval checks remain.

## Checks

The two database snapshots cover all five migrations. The twelve failures
from the main control run are recorded in CONTROL-REPAIRS-1.md, including
the fault each check must catch. The early join checks cover the build,
type checks, unit parts and architecture before the full pull request run.
