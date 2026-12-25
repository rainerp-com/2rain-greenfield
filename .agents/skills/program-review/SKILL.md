---
name: program-review
description: The whole-app review, as opposed to the review of one packet. Read at
  a stage boundary to decide whether one is due, how to run it and what it returns.
---

# Program review

A packet review cannot see contradictions between packages, drift between the ADRs
and the code, or that the whole effort is aimed at the wrong target. This one can.
It is expensive, so the orchestrator proposes it and the owner decides.

## When to propose one

- A template is about to be copied into many modules.
- A dangerous new area has settled, such as a new posting domain.
- A stage gate, or before the first tenant.
- Defects look systemic, or the build is bending away from the plan.

Not mid-packet, and not when nothing new will be built on the result.

## What it answers: both parts are mandatory

**A. Is the app coherent?** Trace a real request through every layer: definition,
compiler, release, gateway, storage, screen, agent, audit. Look for ADRs the code no
longer matches, half-wired seams, duplicated authority, and any place where tenant
isolation, determinism, no-hard-delete or "one definition, all projections" is
asserted but not enforced.

**B. Are we building the right thing?** A direct verdict, from what building it has
taught us, on whether the north star is still the right goal and whether the
approach (sequence, architecture bets, cadence, launch scope) is the right way
there. "Change the goal" is an allowed answer. The owner decides on it.

## Running and recording it

Read-only, on clean `main`, by at least two independent fresh reviewers that do not
see each other's work. The orchestrator reconciles them. The result is a ranked list
of findings plus the two verdicts, not an enumeration of hypotheticals.

Write `docs/execution/program-reviews/<yyyy-mm-dd>-<milestone>.md`: scope and SHA,
findings with dispositions, the verdicts with reasoning, how the reviewers differed.
Add a ledger row.
