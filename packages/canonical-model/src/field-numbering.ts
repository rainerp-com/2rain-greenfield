import { mustBeGiven } from './older-may-lack.js';
import type {
  FieldNumbering,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';
import { CanonicalModelError, diagnostic } from './diagnostics.js';
import { uniqueScope } from './unique-scope.js';

/**
 * NUMBER-OWN-1: a create-time number that names its series scope. A lower
 * runtime would count every company in one series and leave earlier records
 * without the number the approver was told they get.
 */
export const OWN_NUMBERING_OPERATION_READER = 210;

/**
 * SMALL-GAPS-275: a number that an action gives. A lower runtime would give
 * none, or one at the create. Provisional: renumbered at merge.
 */
export const MOVE_NUMBERING_OPERATION_READER = 244;

/** Whether a design gives a number at an action. */
export function declaresMoveNumbering(revision: unknown): boolean {
  const fields = (revision as { readonly fields?: readonly unknown[] } | null)
    ?.fields;
  return (fields ?? []).some((field) => ownNumberingOf(field)?.onMoves);
}

type Row = Readonly<Record<string, unknown>>;
const rowsOf = (source: unknown, key: string): readonly Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown) =>
  String((value as { readonly targetId?: unknown } | undefined)?.targetId);

/** The actions of a record type that can give a number: those only a person's
 * own press makes. What the database moves itself, and what a customer's answer
 * on a link moves, would leave the number out. `guardable` is the compiler's
 * census of machines only the generic move moves. */
export function numberingMoves(
  revision: unknown,
  entityId: string,
  guardable: ReadonlySet<string>,
): readonly {
  readonly transitionId: string;
  /** The operations a person presses to make this move. */
  readonly operationIds: readonly string[];
  readonly label: string;
}[] {
  const answered = new Set(
    rowsOf(revision, 'customerLinks').flatMap((link) => {
      const purpose = link.purpose as Row | undefined;
      return link.lifecycle !== 'retired' && purpose?.kind === 'decide'
        ? [purpose.approveOperationId, purpose.declineOperationId]
        : [];
    }),
  );
  const pressed = rowsOf(revision, 'operations').flatMap((op) => {
    const effect = op.effect as Row | undefined;
    return op.lifecycle !== 'retired' &&
      effect?.kind === 'transitionStateEffect' &&
      !answered.has(op.operationId)
      ? [{ move: targetOf(effect.transition), id: String(op.operationId) }]
      : [];
  });
  return rowsOf(revision, 'stateMachines')
    .filter(
      (machine) =>
        machine.lifecycle !== 'retired' &&
        targetOf(machine.entity) === entityId &&
        guardable.has(String(machine.machineId)),
    )
    .flatMap((machine) => rowsOf(machine, 'transitions'))
    .map((move) => ({
      transitionId: String(move.transitionId),
      operationIds: pressed
        .filter((one) => one.move === move.transitionId)
        .map(({ id }) => id),
      label: String(move.label),
    }))
    .filter(({ operationIds }) => operationIds.length > 0);
}

/** Why a declared number at an action cannot be given each time, or null. */
export function moveNumberingProblem(
  revision: unknown,
  guardable: ReadonlySet<string>,
): { readonly subject: string; readonly rule: string } | null {
  for (const field of rowsOf(revision, 'fields')) {
    const moves = ownNumberingOf(field)?.onMoves;
    if (!moves || field.lifecycle === 'retired') continue;
    const able = numberingMoves(revision, targetOf(field.entity), guardable);
    if (moves.some((id) => !able.some((one) => one.transitionId === id)))
      return {
        subject: String(field.fieldId),
        rule: `“${String(field.label)}” is given by an action that the system or a customer’s answer on a link also makes, or that is not there. Such a move would give no number. Name another action, or take the number off first.`,
      };
  }
  return null;
}

/** A field's own number of an owner's own type, or undefined. */
export function ownNumberingOf(field: unknown): FieldNumbering | undefined {
  const { numbering } = field as { readonly numbering?: FieldNumbering };
  return numbering?.scope !== undefined && numbering.assignOn === undefined
    ? numbering
    : undefined;
}

/** Whether a design numbers records an owner built when they are created. */
export function declaresOwnNumbering(revision: unknown): boolean {
  const fields = (revision as { readonly fields?: readonly unknown[] } | null)
    ?.fields;
  return (fields ?? []).some((field) => ownNumberingOf(field) !== undefined);
}

/**
 * Release verification writes `V-`-prefixed sentinel values, document numbers
 * included, into the records it arranges. A document sequence may not use this
 * prefix, so a sentinel can never read as a business number of any sequence
 * nor collide with one.
 */
export const VERIFICATION_SENTINEL_PREFIX = 'V' as const;
/**
 * A verification sentinel is its prefix, a hyphen and hexadecimal digest
 * digits, cut to the field's length. A numbered field keeps at least sixteen
 * of those digits (64 bits), so the records one verification arranges keep
 * distinct numbers in a key that refuses duplicates.
 */
export const VERIFICATION_SENTINEL_MINIMUM_LENGTH =
  VERIFICATION_SENTINEL_PREFIX.length + 1 + 16;

/**
 * A numbered field is assigned by the server on create and is nobody's input.
 * It must be a required text field under a case-insensitive unique business
 * key -- the backstop among live records of its key scope; the allocator's
 * scan of every record of the tenant, archived and in every company, is what
 * keeps a number from being reused -- and long enough for its first number
 * and for release verification's sentinels. Nothing may offer it for entry:
 * no editor field, no composition binding. A declaration the runtime could not
 * honour is refused here.
 *
 * NUMBER-OWN-1: a create-time number that names its `scope` is an owner's own.
 * It may stand on a field the type already has, whose storage does not change,
 * so neither presence nor a unique key is asked of it: nobody can write the
 * field, and the allocator reads every stored number of the series under one
 * lock. A key it does have must agree with the series.
 */
export function validateFieldNumbering(
  model: VersionedNormalizedApplicationPackage,
): void {
  const fail = (id: string, reason: string): never => {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_SCHEMA_INVALID',
        '$.fields.numbering',
        reason,
        'number a required, uniquely keyed text field that no form or task writes',
        id,
      ),
    ]);
  };
  const numbered = new Map<string, string>();
  const sequences = new Set<string>();
  for (const field of model.fields) {
    if (!('numbering' in field) || !field.numbering) continue;
    const numbering = field.numbering;
    const id = String(field.fieldId);
    if (field.fieldType.kind !== 'textFieldType')
      fail(id, 'a document number is a text field');
    const own = numbering.scope !== undefined && !numbering.assignOn;
    if (typeof field.businessKey === 'object' && !own)
      fail(id, 'a document number cannot declare a scoped unique key');
    if ((numbering.earlier || numbering.notCounted) && !own)
      fail(id, 'only an owner’s own number says what earlier records get');
    const moves = numbering.onMoves;
    if (moves) {
      if (!own) fail(id, 'only an owner’s own number is given by an action');
      if (numbering.earlier)
        fail(id, 'a number an action gives is never given to earlier records');
      if (mustBeGiven(field))
        fail(id, 'a number an action gives is absent until then');
      // Release verification tries a unique key by creating records, and a
      // create never writes this field; the series' lock is what keeps two
      // records apart.
      if (field.businessKey && field.businessKey !== 'none')
        fail(id, 'a number an action gives carries no unique key');
      if (
        new Set(moves).size !== moves.length ||
        !model.stateMachines.some(
          (machine) =>
            machine.lifecycle !== 'retired' &&
            machine.entity.targetId === field.entity.targetId &&
            moves.every((move) =>
              machine.transitions.some((t) => t.transitionId === move),
            ),
        )
      )
        fail(id, 'the actions that give a number are its own record type’s');
    }
    if (own) {
      const owned = model.entities.some(
        (e) =>
          e.entityId === field.entity.targetId &&
          'companyOwnership' in e &&
          e.companyOwnership === 'entityOwned',
      );
      const key = uniqueScope(field.businessKey);
      const everywhere =
        key === 'everywhere' ||
        field.businessKey === 'tenantEnvironmentCaseInsensitiveUnique';
      if (field.collation !== 'unicodeCaseInsensitive')
        fail(id, 'a number is compared without regard to case');
      if (key === 'parent')
        fail(id, 'a number is not counted within a parent record');
      if ((numbering.scope === 'legalEntity') !== (owned && !everywhere))
        fail(
          id,
          'a number is counted per company on a company-owned type, and over the tenant on a shared type or a field unique across companies',
        );
    } else if (numbering.assignOn) {
      // OPEN-ITEM-1: assigned at issue, counted per company. A draft has no
      // number, so the field is optional; uniqueness is the issued-number
      // ledger's (unique per company and series), not a tenant-wide key, so
      // two companies may each issue PREFIX-000001. The compiler binds the
      // transition to a declared open-item issue.
      if (numbering.scope !== 'legalEntity')
        fail(id, 'a number assigned at issue is counted per company');
      if (mustBeGiven(field))
        fail(id, 'a number assigned at issue is absent on a draft');
      if (field.businessKey && field.businessKey !== 'none')
        fail(id, 'a number assigned at issue carries no business key');
    } else {
      if (numbering.scope !== undefined)
        fail(id, 'only a number assigned at issue names its series scope');
      if (field.presence !== 'required')
        fail(id, 'a document number is required on every record');
      if (field.businessKey !== 'tenantEnvironmentCaseInsensitiveUnique')
        fail(id, 'a document number is a tenant-wide unique business key');
    }
    if (numbering.prefix === VERIFICATION_SENTINEL_PREFIX)
      fail(
        id,
        `the prefix ${VERIFICATION_SENTINEL_PREFIX} is reserved for release verification sentinels`,
      );
    // The first number is the start padded to the minimum digits; a start
    // wider than that minimum widens the first number itself.
    if (
      field.fieldType.kind === 'textFieldType' &&
      field.fieldType.maximumLength <
        numbering.prefix.length +
          1 +
          Math.max(numbering.minimumDigits, String(numbering.start).length)
    )
      fail(id, 'the number field is shorter than its format');
    if (
      field.fieldType.kind === 'textFieldType' &&
      field.fieldType.maximumLength < VERIFICATION_SENTINEL_MINIMUM_LENGTH
    )
      fail(
        id,
        `a number field holds at least ${String(VERIFICATION_SENTINEL_MINIMUM_LENGTH)} characters, so release verification sentinels keep 64 bits`,
      );
    if (sequences.has(numbering.sequenceId))
      fail(id, 'each document sequence numbers one field');
    sequences.add(numbering.sequenceId);
    numbered.set(id, numbering.sequenceId);
  }
  if (numbered.size === 0) return;
  for (const surface of model.surfaces) {
    const editor =
      'documentEditor' in surface ? surface.documentEditor : undefined;
    for (const field of [
      ...(editor?.headerFields ?? []),
      ...(editor?.lineFields ?? []),
    ])
      if (numbered.has(String(field.fieldId)))
        fail(
          String(field.fieldId),
          'an assigned number is not an editor field',
        );
    for (const value of editor?.createValues ?? [])
      if (numbered.has(String(value.fieldId)))
        fail(String(value.fieldId), 'an assigned number is not a create value');
    const composition =
      'composition' in surface ? surface.composition : undefined;
    for (const action of composition?.actions ?? [])
      for (const step of action.steps)
        for (const binding of step.bindings)
          if (binding.path.some((segment) => numbered.has(segment)))
            fail(
              String(action.actionId),
              'an assigned number is not a composition input',
            );
  }
}
