# PICK-1-BILLING — The day a button drafts its bill

Status: work in progress; independent source ACCEPT, runtime proof and joined CI owed.
CI tier: pull request
Critical: money, calendar, company separation, permission, migration 0564.

## For the owner

A company can choose whether a billing button leaves the bill's date empty
until someone types it or fills it with the day the company says it is when
pressed. The date remains editable until Issue; a draft already there keeps its
own date. The amounts, currency, customers, posting and rights are unchanged.
This choice remains closed in the real sign-in.

**Rule Zero.** `MAKE_BILL` states the choices of the existing bill engines and
the one new answer. `draftBillDay` sets the choice on one declared button; no
page or trade is named. The same `billDayAtPress` fills the day for the existing
line, stock and time bill engines. The general document writer retains the date
of an existing draft. The default is unchanged and asks no new calendar query.

## Claims and gates

- `DocumentGenerationBillTarget.dated` is optional and permits only `pressDay`.
  Customize lists a valid button, explains its effects, and applies/removes the
  answer; the bill declaration itself cannot supply that answer directly.
- The new answer makes a company calendar a need of a described billing button.
  A chosen press samples one instant and asks `platform.billing_draft_day` once
  when needed, with its own company. New drafts and new claims earned on the
  press share that civil day, including each customer's draft and the precise
  business-day boundary. Typed dates, stock periods and worked dates keep their
  basis. An existing draft keeps its own date; without the choice no calendar
  query is added. A selected press may need its day for new press-day claims
  onto an existing draft, not to re-date the draft.
- The existing writer and Issue continue to determine all amounts, claims,
  permissions and closed-month checks. The tests compare issued ledger lines
  against a typed day and try lines, shares, stock, time, each-line customers,
  another customer, two company calendars, repeated presses and a closed month.
- Migration 0564 and the TypeScript staff admission list close this answer
  alone and within a set; no real-company enablement is included. The existing
  `closed-parts-in-sets` enumerations derive cases from the staff closed parts.

## Evidence and remaining work

Source read of `aab729cc4a` was REVISE: separate clock readings could date a
draft and its press-day claim on different business days. The correction samples
once per chosen press and uses the civil day rather than an exclusive period
endpoint for its press-day claims. A new injected-clock PostgreSQL test at a
04:00 boundary checks two customer drafts, the precise boundary and an older
draft. Independent source ACCEPT on `394aa7e8a5`; pinned Node 22.22.2. Hosted
run 53269985942 passed bill-making (database and unit), closed-parts-in-sets,
closed-parts-kept, build and typecheck. Hosted run 53266723917 passed both new
clock/earned-day controls; run 53271417008 passed nine of the remaining ten.
The last job restored all 15 tests but failed to attribute the existing-draft
date mutation: the closed-period case reported operation failure before a
date comparison. The four affected tests now explicitly require a successful
join to the same draft with its own date; the closed-period refusals and empty
posting assertions remain. The amended control labels these business assertions
rather than the generic operation error or an unobserved wrong-date issue.
Reproduce this amended control on exact code; fresh independent test read owed.

Join corrected Landing 3, reconcile the duplicate booking day break, regenerate
0564's schema snapshot, pack and regenerate shared lists, and run the changed
architecture/language/reader guards, both type checks, lint and exact joined CI.
Measure the longer billing suite and disabled-vs-enabled timing from actual
execution; do not guess. All customer-facing switches stay closed.

## Test it yourself

In an isolated app with the choice explicitly open, draft a bill with the day
filled by the press, edit its date, and check Issue still refuses a closed
month. Take the answer off and see the next new draft requires a typed date.
The older draft and other company's calendar stay untouched.
