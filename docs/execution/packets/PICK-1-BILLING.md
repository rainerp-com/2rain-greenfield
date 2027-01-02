# PICK-1-BILLING — The day a button drafts its bill

Status: work in progress; no independent ACCEPT or whole-commit database proof.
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
  An existing draft or an old button without the answer does not ask for a date
  from `platform.billing_draft_day`. A new draft asks with its company and the
  press's current instant, not the server's local time.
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
A fresh independent ACCEPT and green required CI are owed before integration.

## Test it yourself

In an isolated app with the choice explicitly open, draft a bill with the day
filled by the press, edit its date, and check Issue still refuses a closed
month. Take the answer off and see the next new draft requires a typed date.
The older draft and other company's calendar stay untouched.
