/**
 * DOOR-1: the marks a role of a program carries beside ordinary permissions.
 *
 * A program (an app of the company, a program outside) always stands in one
 * company. A type that every company shares belongs to none, so its ordinary
 * read answers nobody who stands in one company alone. This mark, held for
 * exactly that type together with the ordinary read, lets a program read it.
 * It is off until the owner ticks it, and it never lets a program change one.
 * A person's role gains nothing by it.
 */
export const PROGRAM_SHARED_READ_PERMISSION_ID =
  'northstar.programs:permission.shared_read' as const;
