# BUILD-MODE-2 · A packet never has to know which number it will get

Gate packet. It changes how migration numbers and reader rungs are **assigned**
at merge time. It never changes what a release, a reader or the database is
allowed to do: no loader, runner, compiler, verifier or runtime check moves.

## The choice

**A (migrations): a merge-time renumber script.** `scripts/renumber-migrations.mjs`.

**B2 (rungs and floors): a merge-time renumber script, not B1.**
`scripts/renumber-rungs.mjs`. B1 (one shared pre-tenant rung per family) was
rejected after reading the consumers, because the rung is not only an ordering:
production code compares it **by exact value** to identify a feature.

- `release-repository.ts`, `request-runtime-view-service.ts` and `compiler.ts`
  check `operationFloor !== DOCUMENT_POSTING_OPERATION_READER` (and the same
  ladder for open items, line totals, templates, booking, validation).
- `board-admission.ts` refuses `floor === BOARD_READER` without a board.
- `billing-quote.ts` honours role sources only when
  `minimumVersion >= BILLING_ROLE_SOURCE_READER`.
- `request-runtime-view.ts` serves a release when its floor is at or below
  `maximumSupportedVersion`.

With one shared rung, two features become indistinguishable: a binary that
reads feature F1 at the shared rung would serve a release carrying feature F2
at the same rung and ignore F2's declarations (the archived-runtime probes run
exactly such older binaries in CI), and every exact-value gate above would
accept the other feature's floor. That is the case the prompt names: B1 could
let an older reader serve a release it cannot read. So B2.

## What changes

1. Both scripts run **by the integrator, on the packet branch after
   `git merge origin/main` into it** (git-workflow step 1), before pushing.
   Default `--base origin/main`. They rewrite the working tree, print every
   rename, and print what is left by hand. `--check` reports without writing
   (exit 1 when a renumber is owed). Preflight does not run them: preflight
   runs before the merge, when the collision is not yet in the tree.
2. Migrations: every `db/migrations/*.sql` not on base is renamed, in its
   current order, to base's count + 1, + 2, ... Every exact stem
   (`0080_slug`) in every tracked or new text file is rewritten in one pass
   (census keys, expected-red manifests, tests, the pin). Bare numbers
   (`0080` without slug) in files the branch changed are listed, not
   rewritten. It names the two schema snapshots and the CI command that
   regenerates them.
3. Rungs: the rung constants are every `export const *_READER|*_FLOOR = <int>;`
   in `packages/canonical-model/src`. Family by name: `_OPERATION_READER`,
   `_QUERY_READER`, `_AGENT_READER`, `_SURFACE_FLOOR`/`_SURFACE_READER`; the
   one base exception (`BOOKING_FULFILMENT_READER`, operation) is listed in the
   script. A new plain `_READER` is surface only when its value sits inside the
   surface range on base; otherwise the script refuses and asks for a family
   suffix. A family's top on base is its highest constant, and for surface also
   the runtime's literal maximum. New constants whose values collide with or
   sit below the base top are moved, in order, to top + 1, + 2, ...; the exact
   declaration line is rewritten everywhere (manifests' `original` included).
   The surface literal in `request-runtime-view.ts` moves only when it equals
   one of the branch's old values. Rung-bearing lines with the old number
   (comments, `minimumVersion:` literals) in changed files are listed.
4. New build-mode switch `mergeTimeRenumbering`. Docs and AGENTS.md step.

## Failure modes

- **A wrong rename.** Refused, not guessed: a base migration missing, renamed
  or edited on disk; a base rung constant missing or with a changed value; a
  base stream that is not contiguous; a target name or value already on base;
  a new rung whose family the name does not give. A rename that is wrong but
  passes these (an unlisted bare reference) fails loudly: the loader's
  contiguity check, the migration-pin test, the expected-red runner (an
  `original` it cannot find) and the runtime pin test
  (`request-runtime-view.test.ts` pins the literal to the constant).
- **A renumber colliding with a migration already applied somewhere.** A
  database that applied the branch's `0080_a` and then meets the renumbered
  stream finds `0080_b` at position 80; `runMigrations` refuses with
  `migration order drift` (names and checksums are compared position by
  position). It never re-applies or skips. Pre-tenant (ADR-0066) such a
  database is a CI or dev database and is re-created. The script also refuses
  to rename anything already on base, so a migration that reached `main` is
  never renumbered.
- **Idempotence.** A second run finds every new migration after base's count
  and every new rung above base's top, and writes nothing.
- **A rung moved that was deliberately shared with a base rung.** Literal
  reuse of a base value by a new constant is treated as a collision and moved;
  reuse must be written as a reference (`= OTHER_READER`), which the script
  never touches.

## Strict mode is untouched

With build mode off (`enabled: false`, switch false, no `build-mode.json`, or
`NORTH_STAR_BUILD_MODE=off`) both scripts refuse with exit 2 before reading
or writing anything: renumbering is by hand, exactly as today. No existing
gate reads the new switch. A test pins both behaviours on a fixture tree.

## Owed before first tenant

The hardening pass turns the switch off. After the first tenant a migration or
rung that reached any deployed database or binary is fixed for ever; the
script's refusal to rename base names is what keeps that true, and the
preceding-binary proofs (FIRST-TENANT-OWED) still apply to every rung.
