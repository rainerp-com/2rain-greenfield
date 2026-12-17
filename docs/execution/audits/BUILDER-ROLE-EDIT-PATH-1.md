# BUILDER-ROLE-EDIT-PATH-1: no Customize change can carry a staff role

Baseline: `origin/main` `7c66da8b5a042ad1c4ff635e81169dc0ec477c7f`. The role
helper (`proposeStaffRole`) is only on `origin/codex/selected-staff-permissions`
`05ca85295e97502fc20701bac9f41e5ae0bae925`; it is not on this main.

Result: there is no existing product path that turns one role proposal into
one editable Customize change. Making one needs a new change contract and a
policy decision, both outside this packet. No code is proposed here.

## What exists

- A Customize change is a `CustomizationPatch`
  (`packages/customization/src/patch.ts:708-720`): one member of
  `SinglePatchSchema`, or a `changeSet` of `ChangeMemberSchema` members.
  `CUSTOMIZATION_PATCH_KINDS` (`patch.ts:722-789`) lists every kind.
- No kind writes `staffRoles`. `applyCustomizationPatches`
  (`apply.ts`, dispatch ending at `apply.ts:449-451`) has no case for it, and
  nothing under `packages/customization/src/apply/` assigns `staffRoles`.
  The only reader in Customize is review text, which tells the owner
  "Other roles cannot be given them yet" (`render.ts:2250-2258`).
- The closest precedent is `narrowPermission` / `unNarrowPermission`
  (`patch.ts:638-653`, `apply/permission.ts`). It only removes one role's use
  of one action (`operationRoleNarrowings`); it cannot add a role or a
  permission.
- Storage is not the blocker: since migration 0042 the stored patch kind is
  any identifier matching the payload's `kind`
  (`db/migrations/0042_customization_patch_kind_identifier.sql:7-10`), so a new
  kind needs no migration.

## The smallest exact path

One new single-patch kind, for example `addStaffRole`
`{ kind, roleKey, label, permissionIds }`, applied to the authored definition
by the same rules as `proposeStaffRole`: explicit active IDs only, refuse
empty, repeated, unknown, inactive, `northstar.runtime:` IDs and the `'all'`
wildcard, always `manageStaff: false`, never change an existing role, refuse a
key or label collision, validate through the released schema. Manual and AI
drafts would share it because both are parsed by `parseCustomizationPatch` and
applied by `applyCustomizationPatches`; neither may bypass it.

Files that must change, all shared contracts or registries this lane may not
edit:

| Where | Why |
| --- | --- |
| `packages/customization/src/patch.ts` (`singlePatchKinds`, `CUSTOMIZATION_PATCH_KINDS`) | the change contract and the kind list |
| `packages/customization/src/apply.ts` + a new `apply/` module | apply the member to `staffRoles` |
| `packages/customization/src/upgrade-diagnostics.ts:71` | the upgrade kind registry (`satisfies CustomizationPatchKind[]`) |
| `packages/customization/src/upgrade-replay.ts` (pattern at `:761`) | what a replay refusal means (collision, retired permission) |
| `packages/customization/src/ai-draft-kinds.ts` (pattern at `:550-559`) | the AI drafter's kind registry; otherwise AI cannot draft it |
| `packages/postgres-provider/src/customization-service.ts:2373-2394, 4483-4485` | the author gate and the change label, as for `narrowPermission` |
| `packages/customization/src/render.ts:2250-2258` | review text that states which permissions the new role lists |
| `apps/web/src/customize-screen.ts` (pattern at `:2152, 2493, 2821`) | the manual form; the kind is unusable by hand without it |

After release, nothing else changes: `packages/canonical-model/src/normalize.ts:376-387` keeps and sorts
the role, `north_star_internal.staff_role_catalog` (0118) versions it, and the
existing role choice, grant decision, passkey, verifier and grant ceiling
apply. BUILDER-ROLE-CATALOG-PROOF-1 (`b3b179913`) shows that tail working on a
test-installed role.

## The policy decision needed first

Today the only gate on access-shaped Customize changes is Customize author
permission (`northstar.runtime:permission.customize_author`, read by
`platform.customization_permission_roles()`, migration 0040), and those
changes can only narrow. A role definition widens what can later be granted.
Someone must decide:

1. whether a Customize author (not only someone who may manage staff) may
   propose a role, and whether the customize reviewer is the right
   independent reviewer for it;
2. whether AI may draft it at all, or only fill the form for a person;
3. whether an edit to an existing custom role is allowed (each released edit
   is a new sealed catalog version) or only add and retire.

The grant itself stays guarded either way: assignment still needs a grant
decision, a passkey and the ceiling (a grantor must hold every pair of the
role in that company; the owner is exempt).

## Not done

No code, test, migration or registry edit. Nothing was run; this is a reading
of the code at the baseline.
