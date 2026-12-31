import { active, rows, target } from '../../canonical-model/src/record-fact.js';

/**
 * ONE-COPY-4: what every option of a booking reads from a design before it
 * offers or drafts anything: the hand-over of a role, the page of its record
 * and the tasks on it. One place, so that a cure reaches every option.
 */
export { active, rows, target };
// Written out: the build names this type in what it declares.
export type Row = Record<string, unknown>;

export const ns = (value: string) => value.split(':')[0]!;
export const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
export const bookingOf = (op: Row) => op.booking as Row | undefined;
/** The task of an operation on a page. */
export const taskOf = (operationId: string) =>
  operationId.replace(':operation.', ':action.');
/** The hand-overs of the roles that are followed unit by unit. */
export const handOvers = (source: unknown) =>
  rows(source, 'operations').filter(
    (op) =>
      active(op) &&
      bookingOf(op)?.bindingVersion === 'booking.fulfilment/v1' &&
      bookingOf(op)!.kind === 'unit' &&
      bookingOf(op)!.operation === 'start' &&
      bookingOf(op)!.fulfilmentMode === 'tracked',
  );
/** The operations an option made, retired ones too. */
export const heldBy = (
  source: unknown,
  made: Readonly<Record<string, string>>,
) => {
  const ids = Object.values(made);
  return rows(source, 'operations').filter((op) =>
    ids.includes(String(op.operationId)),
  );
};
export const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
/** What a role is called, from the name of its hand-over. */
export const roleLabel = (start: Row) =>
  String(start.label ?? '').replace(/^Hand over /u, '');
export function ownerPage(source: unknown, ownerEntity: string) {
  const local = (ownerEntity.split(':')[1] ?? '').split('.').slice(1).join('.');
  return rows(source, 'surfaces').find(
    (s) =>
      s.surfaceId === `${ns(ownerEntity)}:surface.${local}_detail` &&
      s.surfaceRole === 'record' &&
      active(s),
  );
}
export const actionsOf = (page: Row | undefined) =>
  rows(page?.composition, 'actions');
/** What the right to correct hand-overs is called in this design. */
export const correctRight = (source: unknown, booking: Row) =>
  String(
    rows(source, 'permissions').find(
      (p) => p.permissionId === booking.stewardPermission,
    )?.label ?? 'Correct hand-overs and returns',
  );
/** The order in which roles are offered. */
export const byOwnerAndRole = (
  a: { readonly ownerLabel: string; readonly role: string },
  b: { readonly ownerLabel: string; readonly role: string },
) => `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`);
/** Why an option cannot stand on the page of a role's record: the page is
 * missing, or the task the role starts with is not on it. */
export function pageProblem(
  source: unknown,
  operation: Row,
  says: {
    readonly noPage: (owner: string) => string;
    readonly noBookings: (role: string) => string;
  },
  role = roleLabel(operation),
): string | null {
  const entity = String(bookingOf(operation)!.ownerEntity);
  const page = ownerPage(source, entity);
  if (!page) return says.noPage(labelOf(source, entity));
  const task = taskOf(String(operation.operationId));
  return actionsOf(page).some((a) => a.actionId === task)
    ? null
    : says.noBookings(role);
}
