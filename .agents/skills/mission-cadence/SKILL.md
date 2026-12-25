---
name: mission-cadence
description: How a vertical is chartered, checkpointed and recorded, with the
  packet record template. Read before chartering work or writing a record.
---

# Charter, checkpoints, record

## The charter (at most 60 lines)

1. The outcome in the user's words, and the slices in order, each one something a
   user can observe.
2. What exists today with file evidence, and what is missing.
3. The Critical paths it touches (`AGENTS.md` §4), so its review is planned.
4. Decisions already made, with the ADR or plan section, and what is reserved for
   the owner.
5. Deliverables no gate would notice missing, as explicit acceptance criteria.

## Working

- Finish a slice, commit, push, start the next. Commit early: a session can die.
- Commit before any mutation test; controls revert with `git checkout --`, which
  destroys uncommitted work.
- Each slice ends with a **"Test it yourself"** block: steps with expected
  observations that the owner can run in under ten minutes without reading the
  diff. Nobody waits for it.

## The packet record (at most 80 lines)

```
# <packet> — <outcome in one sentence>

Status: BUILT | STOP (<plain reason>)
CI tier: full <run URL>        (or `pending full` until the run exists)
## Claims            (numbered, one line each; the review tests these)
## Decisions         (one line each: what and why)
## Controls          (the five areas of AGENTS.md §5 only: entry -> claim it kills)
## Gates             (what ran, at which SHA; the review's verdict; anything red or not verified)
## Test it yourself
## Filed             (non-blocking findings, one line each)
record-claim block
```

The `record-claim` block carries `schemaVersion`, `packet` (the record's filename
stem), `base`, `head` (the last executable commit, with a `Packet: <ID>` trailer),
`changedPaths` and `symbols`. `scripts/check-records.sh` checks it. A docs-only
packet owes no block.
