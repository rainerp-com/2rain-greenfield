# ONE-COPY-3 — what a record ID looks like is written once

Status: BUILT
CI tier: pull request
Lane: packet/ONE-COPY-3, on the final commit of ONE-COPY-4.

## Purpose

The pattern that says whether a text is a record ID stood in 83 files, 95 times, in 15 spellings.
Whoever changes the rule has to find them all. It now has one file,
`packages/canonical-model/src/record-id.ts`, with four patterns, because the places do not all accept the same.
Nothing is accepted or refused that was not before.

## What was found, and what it became

| shared pattern | accepts | places / files | spellings that stood there |
|---|---|---|---|
| WHOLE_ID | small letters | 56 / 51 | `-[0-9a-f]{4}-` written out 21 (/u) and 1 (no flag); `(?:[0-9a-f]{4}-){3}` 15; `(?:-[0-9a-f]{4}){3}-` 13; `[a-f0-9]` 4; `[\da-f]` 2 |
| WHOLE_ID_ANY_CASE | capitals too | 16 / 14 | written out 7; `(?:…-){3}` 5; `(?:-…){3}-` 2; `[a-f\d]` 1; `[\da-f]` 1 (all /iu) |
| VERSIONED_ID | small letters, versions 1 to 8, usual variant | 4 / 4 | 3 (/u), 1 (no flag) |
| VERSIONED_ID_ANY_CASE | the same, capitals too | 19 / 18 | 14 (/i), 5 (/iu) |

Replaced: 37 places in 36 files. The other 58 stand in 47 files and wait: nearly all of those files were being changed by
another branch on 30 December 2026, and a second cut takes them when they are free. Four wait for another reason: `release-activation-service.ts`
and `release-approval-service.ts` (asked for by the orchestrator), and two files that lean on nothing on purpose:
`platform-runtime/src/trust/contracts.ts` (its package has no dependency) and `legal-entity-scope-kernel.ts` (a pure
reference evaluator that others prove themselves against).

Left, because they accept something else: an ID inside a longer text (`company-code.ts`, whose `RECORD_ID` finds one with or
without dashes, `outside-pictures.ts`, the gateway's global replace), an ID with a suffix or a signature behind it
(`record-codes.ts`, the review tokens), an ID in an address (`contact-http.ts`), version 4 only
(`assistant-endpoint.ts`), a prefix (`list-declaration.ts`), and every pattern inside SQL.

## The commits

1. e159072e9f: 34 files.
2. 98dc3df455: `contact-http.ts` and `contact-upload-http.ts` alone, because people who are not signed in stand before them.
   The same check at the same place: the same status, the same words, before anything is read.
3. 963a7aa7d4: the listing check leaves out a pattern for version 4 only (the reader's point).

## Proof

- Every spelling beside its shared pattern, 36,372,480 texts: each UTF-16 unit at each of the 36 places, and the edge
  cases (capitals, blanks, a new line at the end, empty, a nil ID, too long, other scripts). No difference.
- `test/unit/record-id.test.ts` keeps a smaller form of that: 21 awkward texts with the answer written out, and 592
  characters at each place, for all 15 spellings.
- The listing check of ONE-COPY-1 has a third kind, "record ID", with an example of each of seven spellings. It lists 58
  places in 47 files; `strict` stays false.
- One break-it entry (BILL-REVERSAL-HISTORY-1, history-identity) names the new text. No new controls: no rule changed.
- 287 unit and architecture tests that touch the changed files, lint, boundaries, and the types of
  every changed file with all it imports. The type check found one fault: `company-code.ts` already exported another
  `RECORD_ID` from the same package. Hence WHOLE_ID.

## GitHub

Run 52861473479 at 963a7aa7d4, all green: `customer-link-uploads` and `read-link` (the pages for people who are not signed
in), `record-codes` and `bill-clearing-history`.

## Read

A fresh Opus reader read the whole of it, the public commit by name: both accepted, no MUST. It compared every place position by
position over every Unicode character, found the code of all 36 files otherwise identical, and every text the two public files send to
a browser unchanged. The visitor's keys are still checked before that route's first database read. It ran the re-aimed
control: broken, only the named test fails. Its two SHOULDs are done: version 4 only is not listed, and this record says why
the rest wait.

## Not run here

The other PostgreSQL files, the compiler, integration and browser suites and the whole type check: the batch's full run.
