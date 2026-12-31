/**
 * DOOR-1: the marks a role of a program carries beside ordinary permissions.
 *
 * A program (an app of the company, a program outside) always stands in one
 * company. A type that every company shares belongs to none, so its ordinary
 * read answers nobody who stands in one company alone. This mark, held for
 * exactly that type together with the ordinary read, lets a program read it.
 * It is off until the owner ticks it, and it never lets a program change one.
 * A person's role gains nothing by it.
 *
 * One mark for each type: a role holds a permission on one resource only. The
 * database asks for the same one (`program_type`, migration 0450).
 */
export const programSharedReadPermissionId = (entityId: string): string =>
  `northstar.programs:permission.shared_read_${entityId.slice(entityId.indexOf(':entity.') + ':entity.'.length)}`;

/** DOOR-2: the mark "may ask a person for this act", never the act's own right:
 * whatever goes wrong in the door, the gateway refuses the act itself. */
export const programAskPermissionId = (permissionId: string): string =>
  `northstar.programs:permission.ask_${permissionId.slice(permissionId.indexOf(':permission.') + ':permission.'.length)}`;

/** The mark of a role that is for an app and not for a person. The database lets
 * no person hold a role with it, and no app one of the company's without it. */
export const APP_ROLE_GRANT = [
  'northstar.programs:permission.app_role',
  'northstar.programs:scope.app_role',
] as const;
