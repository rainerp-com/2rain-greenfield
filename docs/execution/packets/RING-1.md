# RING-1: a company's own code says what it needs, what it may answer and why it may say no

Status: CODE FINAL (the five repairs passed independent review, joined checks pending, closed in the real sign-in)
CI tier: pull request
**For the owner.** Nobody can tell by reading what a program will do. So the program now says it beside its code, and the system holds it to that every time it runs.
- **What a program says:** which boxes it reads, which it cannot do without, every answer it may give, every reason for a no with what helps then, and whether it asks somebody for a yes.
- **An example.** "Cask grade" says that it answers "large" or "small" and needs "Wood". If it ever answers something else, nothing is saved: *"Cask grade" gave an answer that it does not state, for "Grade". Nothing was saved. The owner can mend "Cask grade" or take it off: in Customize, under "Your calculations and queries".* And "Wood" has the mark of a needed box on the form.
- **What people who work today notice:** nothing at a save, until such a statement is written and agreed. Whoever changes the set-up sees a box "What it states", a button that proposes it, and "Take off" beside a calculation, which only queries had. The assistant writes the statement together with new code.
- **A program of today goes on as it is.** One press writes a proposal out of its type and what it gave in its runs. A person reads it, makes it narrower and saves it. The same for a workflow: what it fills in, and how long it waits. One that does something else stops.
- **Records from before** keep an empty box. Their next change has to fill it in, and says which one and where. That is so today too; only the words are new.

Branch `packet/RING-1`, from `packet/CHECK-JOIN-1` at 154b806074, with `packet/BATCH-307` at bec1ce1b0. **Closed in the real sign-in** by both walls, as before: `saveLogicBlock`, `removeCompanyRule` and `saveWorkflow` stand in `STAFF_KINDS_NEVER_OPENED` and in the function of the database. Migration, table, grant, right, package: none. Reader numbers after joining BATCH-309 are 425 for operations and 427 for surfaces.
**RULE ZERO. Which blocks make this?** The blocks a company has: its own calculations, rules and workflows. No type, trade or page is named; the tests stand on made-up types.

## What is there, by the order
| | Where | Shown by |
|---|---|---|
| 1 stated beside the code, proposed by one press | `code-ring.ts`, `logic-block.ts`, Customize | `code-ring-states`, `code-ring-customize` |
| 2 held at each save, by the host | `code-ring-held.ts`, asked by `logic-block-binding.ts` | `code-ring.test.ts` on PostgreSQL: a new record, a change, an action with a value, a line, a file, the form's page |
| 3 a needed box is marked, or the set-up is refused where a form hides it | `projections.ts` (the one contract of forms, files, programs, assistant), `popup-actions.ts`, `outside-form.ts`, `logic-block-verification.ts` | the same, and `code-ring-states` |
| 4 the check reads it: R1, R2, R3, and two programs that want different things of one box | `config-blocks.ts`, `config-condition.ts` | `code-ring`, `code-ring-states` |
| 5 the same ring around a workflow | `workflow-ring.ts`, asked by `workflow-sdk.ts` | `workflow-flow`, `code-ring-customize` |
| 6 old releases, an upgrade, a step back, the time | below | below |

- **Bytes:** 93 designs of the repository compiled before (154b806074) and after (30ec15a99, without batch 307): the same release, the same types, findings and hints of the check, each one. None of them has a ring. Without a statement the workflow SDK is the very object it was; its declarations do not change, so no live workflow stops.
- **An upgrade:** our base with a new word in it, the company's changes made again: the statement is the same to the byte (unit). **A step back** and forward again: on PostgreSQL.
- **The time of a save**, one after another, 60 each, the middle one: without own code 16.0 ms before, 16.8 after; with own code 273.6 before, 272.3 after; with own code in a ring 267.6. So a ring costs nothing that can be measured.

## Each new function that can be called
| | Who |
|---|---|
| `proposeCodeRing` | whoever may try a calculation in Customize, by the same check; it records nothing |
| `proposeWorkflowStates` | whoever may draft a change; it makes a draft, which waits for a yes like any other |
| `removeCompanyRule` on a calculation | as before for a rule or a query: a draft, then a yes |

## Corrections after the first read at 957a025265

- A refusal reason has one purpose. A calculation cannot also promise a value for it or put it in a field. The host checks this again on a save.
- Two fixed amounts are compared after applying their decimal places. The integer 100 stores 1.00 when two digits follow the point. With no digits after the point it stores 100.
- A default can supply a new record. Someone editing an older blank record must be able to fill in anything a later calculation needs. The check refuses a form that hides the field or a rule that leaves the field editable only at creation.
- An example has to give an answer or refusal the program states on every use. This applies to drafts and to the stored program when the release is checked. Questions used to suggest a statement are separate.
- Spaces alone leave a required text field empty on an action as on a save.

No database change, new right or opening. The tests use invented records. The two controls in `RING-1.expected-red.json` directly exercise the save and the comparison of fixed amounts.

## Joining BATCH-309

The join at 598391b6af keeps the installer’s list of closed changes and
the database unchanged. The workflow statement in `grants.states` is checked
when the workflow runs. A wish in `wishes` remains for the owner to read
and grants nothing. The assistant describes both separately. The workflow
surface reader is 427. The calculation operation reader remains 425.

The generated lists have 844 distinct core unit files, including seven
without individual timings. The two database tests share group 918.
At 95ec0a8cf8 all seven new unit cases and the four authority checks
passed. One older action test hit its five-second busy response locally.
The three controls in run 53113398252 each failed for the expected reason
and passed again after restoration. Lint and formatting passed.

## Earlier checks through 957a025265
- **On the commit `CODE FINAL RING-1` itself:** `pnpm build` and both type checks: green. It was pushed after they were.
- **PostgreSQL**, on 69dbc7e6d and the same product files since: `code-ring` 12, `code-ring-customize` 7, seven files `logic-block-*` 14, `company-rule-engine`, `company-query-own`, `workflow-company-query` 5, `setup-check` 5, `outside-form` 4, `workflow-proposals` 12: all pass.
- **Unit and integration:** the 122 files that name what is touched, and the 12 others of the check: all pass but two. `fab-gaps-3-s1` has one red: two files of CHECK-JOIN-1 write a text that looks like a capability (on the board for CHECK-JOIN-2, not cured here). `change-kind-descriptors` does not load alone, on the base neither; its suite was not run.
- **`test/architecture`** without `record-claim-fidelity` and `test-lock-observability`: reds left are four "matrix ..." that want a real Docker, and two of `ci-checkout` that want the whole history; those two are red on the base here too.
- eslint on the files of this packet, prettier on all that differ from 307, `regen-shared --check`, `check-expected-red.sh`: green. The two commits of 307 merged last are tests alone; nothing was run again for them.
- **Not run:** the full suite, clicks in a browser, `config-*.proof` (no statement of the check changed but those of own code and workflows).

## For the reader to look at
- `logic-block-authority.test.ts` has `code-ring-held.ts` in its list. It is handed values and runs nothing; the test holds what it imports to two files.
- Two pins of `company-rule-pins.json` (the assistant's schema and words) are new on purpose. Two tests have the new sentence for taking off something that is not there.

## Limits
- A box that a program needs only to fill an empty one is refused in words, and not marked. An action's own form does not mark it either, for the record may have it already; the refusal names it.
- A rule of an action that fails is gone on without, as before, and says so. Its answers are yes or no, so there is nothing else it could state.
- An answer beyond the bounds of its use stays "not known" in the check; the save refuses it.
- "At most so many days" is held against each wait alone, not against a whole run.
