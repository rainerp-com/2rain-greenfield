by CHECK-JOIN-2, 2027-01-01T06:04Z

RIGHTS, a possible fault of today, found by CHECK-JOIN-2. READ in the code, NOT pressed; nobody has it.
WHAT: "Restrict this action" keeps a role by the key under which it is stored, with its version (staff-business:<role>:<version>); the draft and the release keep that text (apply/permission.ts). Whoever asks for the action is held to it by that exact text (current-policy.ts, `excluded.includes(row.role_key)`; the same in SQL by excludedRoleKeys). When the role is changed, its holders move to a new version: at go-live by themselves where it loses something (0195, 0217 staff_narrow_role_holders), else when an owner gives it again. I found nothing that rewrites the restriction then, and the check at a draft (#assertActiveRestrictionRoles) asks only that the OLD version is still there, which it is.
IF SO: after such a change the same people may do again what was taken from them, and nobody is told.
WHOEVER TAKES IT: press it first (by-name-narrows-holders.test.ts has the world: a restriction, then a role that loses a right). The check of a set-up compares without the version, as an owner means it.
