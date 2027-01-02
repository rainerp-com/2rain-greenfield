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

On inherited remote `aab729cc4a`, using the project's pinned Node 22.22.2 and
frozen lockfile, the four unit tests in `test/unit/bill-making.test.ts` passed;
`regen-shared --check` passed; all 10,968 declared deliberate breaks in 960
manifests structurally validated. No actual break was run in this recovery yet.

The branch includes further tests and controls beyond the original stopped
handoff; the older partial database run does not prove this new commit. Run
`bill-making`, `closed-parts-in-sets`, `closed-parts-kept`, schema snapshot,
changed architecture/language/reader guards, both type checks, lint, and each
billing break on the exact integrated commit. Reconcile the booking day break
with the corresponding one in Landing 3, keeping one effective proof. Repack
using Landing 3's shared rules and update the timing/derived lists after it
lands. Record only actual outcomes, including the disabled-vs-enabled timing.
Source read of `aab729cc4a` was REVISE: separate clock readings could date a
draft and its press-day claim on different business days. The correction samples
once per chosen press and uses the civil day rather than an exclusive period
endpoint for its press-day claims. A new injected-clock PostgreSQL test at a
04:00 boundary checks two customer drafts, the precise boundary and an older
draft. Two new controls target the day sample and earned basis; the unchosen
control now targets a single real assertion, and two other controls account for
the additional test. Newly focused clock unit passed (1/1; pinned Node);
the PostgreSQL test and new/updated controls are not yet run. Fresh independent
source ACCEPT on `394aa7e8a5` (no runtime acceptance). Frozen exact-code hosted
run 53266555893 is queued for billing/closed-parts/unit/build/typechecks; the
duplicate local fixture was canceled before starting. Re-measure the longer
billing suite from actual execution rather than guess its added time. Join the
corrected Landing 3, regenerate 0564's schema snapshot and require exact green
CI and review of any executable changes before integration.

## Test it yourself

In an isolated app with the choice explicitly open, draft a bill with the day
filled by the press, edit its date, and check Issue still refuses a closed
month. Take the answer off and see the next new draft requires a typed date.
The older draft and other company's calendar stay untouched.
