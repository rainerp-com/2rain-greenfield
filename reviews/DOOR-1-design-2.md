Verdict: ACCEPT
4220e59b221904c5ac76ee3d7d2d4c20973c3387

The reader wrote: "Verdict: ACCEPT WITH CHANGES (slice 1a may be built; the lane takes the five changes below itself, no further read of the design)". The changes named below are part of the acceptance.

Read by git, only the difference from f58fdf634, against the code of that commit. Nothing was run; what is said about PostgreSQL roles is from its rules, not from a test here. PG = packages/postgres-provider/src, M = db/migrations.

## The five cures asked about, for 1a
| Fault of round 1 | Cured? |
|---|---|
| 1 pass once, then a call handle | Yes. Own transaction committed first, handle kept as a hash, later steps only read. One place in the code breaks it: change 2 |
| 2 a membership names its company; shared types a tick of their own | Yes. One condition is missing: change 5 |
| 3 "who acts" as one closed answer | Yes, with the architecture test |
| 4 guard on who, not on the kind | Yes. Card settlement stays as it is |
| 8 a login of the answering process | The right idea, but not workable as written (change 1), and it promises more than it holds (change 3) |

## Changes
**1. The new login cannot run the existing code, and its own functions would refuse it.**
- "Takes on the role" is not said how. The code asks for `north_star_runtime` as `session_user`, not only as `current_user`: `assertRuntimeLoginRole` (PG/request-context.ts 1168), `MODULE_RUNTIME_READ_ROLE` and `withModuleRuntimeRole` (PG/module-runtime-interpreter.ts 28656-28755), three checks in PG/inventory-posting-service.ts (6058-6123). The first list an app reads stops at the first of them.
- If the role is taken by SET ROLE, `RESET ROLE` and `SET LOCAL ROLE NONE` (the snapshot's restore, `readOnLent`, `releaseConnection`) fall back to a login with no rights. And EXECUTE is judged by `current_user`: a function granted to `north_star_program` alone is then refused, `connection_call_principal` first of all.
- Smallest cure: membership by inheritance, `GRANT north_star_runtime TO north_star_program WITH ADMIN FALSE, INHERIT TRUE, SET TRUE`; the login itself stays NOINHERIT, as the check demands, and nobody issues SET ROLE to the runtime. Then `current_user` and `session_user` are both the program login, row policies and grants of the runtime hold, both resets come back to the right place, and the three functions can be granted to it alone. The checks named above accept one of exactly two login names, from ONE shared constant; every other condition in them stays.
- Test: the 1a list test connects as the real `north_star_program`, never as the runtime; and the login cannot use a table right of `north_star_module_runtime` without switching to it.

**2. The close of a page would fail for every app.** `#endWithLivePolicy` (PG/request-context.ts 985-1007) opens `BEGIN READ ONLY` for whoever has no staff session and calls `setTrustedIdentity` with its default, 'write'. For an app that asks FOR SHARE, which PostgreSQL refuses in a read-only transaction. Cure: ask there with 'read' when the context is a program. The staff way stays untouched. The proof "off in the middle of a page: the page is not sent" covers it, if it looks for the refusal in words and also has the same page with the app on.

**3. "It can never write as a person" is not true yet.** The login has the runtime's EXECUTE rights. Functions that take the person from the transaction's setting and write no trail row would still believe it: `workflow_decline_proposal`, `workflow_stop_run`, `workflow_take_proposal` (M/0394), and the new `connection_key_put` and `connection_key_end`, with which a taken-over process could make a key in the owner's name.
- Smallest cure, in a body 1a changes anyway: `is_not_a_person(t,e,p)` is also true when `session_user` is `north_star_program` and `p` is the person of this transaction. That closes the owner's seat, the answers in the list and stopping a run at once. The key functions must ask through it. Keep the condition on `p`: the function is also asked about other people (0276, 0306).
- What asks only for a right stays open to it (`connection_add`, `connection_set_status` through `connection_guard`). So say it as it is. Owner's line: "so that it can never leave a trail row, a yes or an approval in a person's name". Threat row, add: "and change some settings in a person's name where the function asks only for that person's right".
- Test: as the program login, with the owner's ID in the setting, make a key and decline an ask: both refused.

**4. The owner's table is not whole for 1a.** Nobody gains a right by what is missing, but the list is promised as exact. Add, by name:
- the membership itself (change 1), as a line of its own;
- `connection_add`, body changed: it mints the principal;
- `advance_semantic_aggregate_generation` (0033) and `inventory_business_period` (0073), body changed: they know the new login;
- the new guards on the audit row, the change document, memberships, and confirmation and approval grants;
- the tick `program_shared_read`, off;
- every function of "Who acts" that is moved, by name, from the architecture test's list. "The functions below" names none. About 49 functions ask for AI employees or robots by themselves; most will stay, each with its reason.

**5. The shared tick must be for programs only, in the reader itself.** The rule "a role with `program` goes only to apps" comes with 1b. In 1a PG/current-policy.ts opens a type of all companies on this mark, where until now only a membership without a company did. Cure: it counts only when `whoActs` says program, for action read, with the type's read and the mark in the same live role. Test: a person with the same role and one company gets the refusal of today.

## The other faults, only whether the text promises the cure
5, 6, 7, 9, 10, 11, 12, 13: all promised. MAIL-1 owns the narrowed key reading and the guarded way out; 1a touches neither.

## What needs a read
None of the five before the code. The read after "CODE FINAL DOOR-1A" looks first at changes 1 and 3, and holds the owner's table against the migration.
